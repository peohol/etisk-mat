#!/usr/bin/env python3
"""Trekker ut AGRIBALYSE v3.2 LCA-tall som SEKUNDÆRKILDE-fallback (ADR 0107) for ingrediensene
Poore & Nemecek IKKE har en forsvarlig produktkategori for (f.eks. avokado, sennep, honning,
lønnesirup). Skriver ALLE råvare- og ingrediensradene til et committet, kildebelagt snapshot i
../src/fixtures/agribalyse-lca-fallback.json, så både de kuraterte valgene i koden og agentene
(`environment_candidates` / `fill_gap`) velger blant de samme radene. Hvilken rad som passer en
ingrediens, er et eget, begrunnet valg; skriptet velger ingenting.

Gjør INGEN nettverkskall – leser den lokalt opplastede, godkjente kildefilen i sources/agribalyse/
(src-agribalyse; se docs/source-policy/reviews/agribalyse.md). Resultatet (JSON) er det committede
artefaktet; web/worker leser aldri .xlsx-en i runtime. Skriptet er reproduserbarhets-/provenansgaten:
det skriver snapshotet OG verifiserer at de håndsjekkede fasitverdiene stemmer med kilden.

Vi henter de tre EF 3.1-indikatorene fra arket «Synthese» som har ENHETER som er direkte forenlige
med formelens per-kg-delskårer (environment@1.1.0):
    Changement climatique ............ kg CO2 eq/kg  → kg_co2e            (kol 13)
    Écotoxicité eau douce ............. CTUe/kg       → ctue_ecotox        (kol 24)
    Épuisement des ressources eau ..... m3 depriv./kg → l_water_scarcity   (kol 26, ×1000 i TS)
Arealbruk (Pt), forsuring (mol H+) og eutrofiering (kg P/N) bruker EF-enheter som IKKE matcher
formelens m2_land/g_so2e/g_po4e, så de utelates bevisst (ærlig hull, ikke feil enhet).

Kjør (engangs/ved endring):
    pip install openpyxl
    python3 packages/impact/scripts/extract-agribalyse-fallback.py
"""
import hashlib
import json
import os
import sys

try:
    import openpyxl  # type: ignore
except ImportError:
    sys.exit("Mangler openpyxl. Kjør: pip install openpyxl")

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
XLSX = os.path.join(REPO, "sources", "agribalyse", "AGRIBALYSE3.2_Tableur produits alimentaires_PublieAOUT25.xlsx")
OUT = os.path.join(HERE, "..", "src", "fixtures", "agribalyse-lca-fallback.json")

SHEET = "Synthese"
HEADER_ROWS = 3
CODE_COL = 0      # «Code AGB»
GROUP_COL = 2     # «Groupe d'aliment»
PRODUCT_COL = 4   # «Nom du Produit en Français»
ENGLISH_COL = 5   # «LCI Name» (engelsk)
DQR_COL = 11      # «DQR» (kildens egen datakvalitet: 1 er best, 5 er dårligst)
CLIMATE_COL = 13  # «Changement climatique» (kg CO2 eq/kg)
ECOTOX_COL = 24   # «Écotoxicité ... eau douce» (CTUe/kg)
WATER_COL = 26    # «Épuisement des ressources eau» (m3 depriv./kg, AWARE)

# Gruppene som ikke er ingredienser: sammensatte retter, barnemat og is.
EXCLUDED_GROUPS = {"entrées et plats composés", "aliments infantiles", "glaces et sorbets"}

# Sju koder står to ganger i kilden: én rad som kilden selv merker med feil emballasje, og én rettet.
SOURCE_ERROR_MARKER = 'avec erreur sur l\'emballage'

# Håndsjekkede fasitverdier (climate kg CO2e/kg, ecotox CTUe/kg, water m3 depriv./kg) – verifiserer
# kolonnekartet og at riktig rad treffes. Avbryter ved avvik (provenansgaten).
GROUND_TRUTH = {
    "Avocat, pulpe, cru": (1.55, 19.3, 23.7),
    "Levure chimique ou Poudre à lever": (2.11, 53.8, 3.82),
    "Harissa (sauce condimentaire)": (1.36, 26.0, 6.47),
    "Vinaigre de cidre": (0.841, 17.6, 0.69),
    # Kode 11018 og 11091, håndlest fra «Synthese» av Kunnskap i fasitarbeidet (#622).
    "Vinaigre": (0.96, 16.1, 0.149),
    "Vinaigre balsamique": (0.96, 16.1, 0.149),
    "Ail séché, poudre": (1.77, 19.8, 0.83),
    "Piment, cru": (0.715, 6.57, 0.294),
    "Coriandre, fraiche": (1.03, 24.5, 1.31),
    "Mayonnaise (70% MG min.)": (2.69, 56.3, 4.25),
    "Bicarbonate de soude": (1.61, 88.2, 2.04),
    "Olives vertes, fourrées ou farcies (anchois, poivrons, etc.)": (1.17, 15.6, 2.01),
    "Poivron, vert, jaune ou rouge, cru": (0.715, 6.57, 0.294),
    "Sucre blanc": (0.746, 10.9, 1.8),
    # Kode 11013, 31008, 31034 og 31017, håndlest fra «Synthese» (#683).
    "Moutarde": (1.59, 13.7, 0.436),
    "Miel": (1.57, 19.8, 1.62),
    "Sirop d'érable": (2.3, 12.6, 2.5),
    "Sucre roux": (1.04, 350, 6.6),
}


def round_sig(value: float, sig: int = 4) -> float:
    if value == 0:
        return 0.0
    from math import floor, log10

    digits = sig - int(floor(log10(abs(value)))) - 1
    return round(value, digits)


def main() -> int:
    wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
    sh = wb[SHEET]
    products = []
    failures = []
    unchecked = set(GROUND_TRUTH)
    codes: set[str] = set()
    for i, row in enumerate(sh.iter_rows(values_only=True)):
        if i < HEADER_ROWS or not isinstance(row[PRODUCT_COL], str):
            continue
        name = " ".join(row[PRODUCT_COL].split())
        if row[GROUP_COL] in EXCLUDED_GROUPS or SOURCE_ERROR_MARKER in name:
            continue
        values = (row[CLIMATE_COL], row[ECOTOX_COL], row[WATER_COL])
        if not all(isinstance(v, (int, float)) for v in values):
            continue
        clim, ecotox, water = (float(v) for v in values)
        # Negativt forbruk er et utslag av modellen (godskrevet vann), ikke et avtrykk vi kan bruke.
        if min(clim, ecotox, water) < 0:
            continue
        code = str(row[CODE_COL]).strip()
        if code in codes:
            failures.append(f"  DUPLIKAT kode {code} («{name}»)")
        codes.add(code)
        exp = GROUND_TRUTH.get(name)
        if exp is not None:
            unchecked.discard(name)
            for label, g, e in (("climate", clim, exp[0]), ("ecotox", ecotox, exp[1]), ("water", water, exp[2])):
                if abs(g - e) > max(0.01, abs(e) * 0.02):
                    failures.append(f"  AVVIK «{name}» {label}: kilde {g}, fasit {e}")
        products.append(
            {
                "code": code,
                "product": name,
                "productEn": " ".join(str(row[ENGLISH_COL]).split()),
                "group": row[GROUP_COL],
                "dqr": round(float(row[DQR_COL]), 2),
                "kgCo2ePerKg": round_sig(clim),
                "ctuePerKg": round_sig(ecotox),
                "m3WaterScarcityPerKg": round_sig(water),
            }
        )
    failures.extend(f"  MANGLER «{name}» i kilden" for name in sorted(unchecked))

    if failures:
        print("AGRIBALYSE-fallback AVVIKER fra kilden / mangler rader:")
        print("\n".join(failures))
        return 1

    products.sort(key=lambda p: (p["product"], p["code"]))
    payload_products = json.dumps(products, ensure_ascii=False, sort_keys=True)
    content_hash = "sha256:" + hashlib.sha256(payload_products.encode("utf-8")).hexdigest()
    snapshot = {
        "_meta": {
            "description": (
                "AGRIBALYSE v3.2 «Synthese» (EF 3.1) – sekundærkilde-fallback for ingredienser "
                "uten forsvarlig Poore & Nemecek-kategori. Alle råvare- og ingrediensrader (ikke retter, "
                "barnemat og is). Klimagass (kg CO2e/kg), ferskvanns-økotoksisitet "
                "(CTUe/kg) og knapphetsvektet vann (m3 depriv./kg, AWARE). Enheter direkte forenlige med "
                "environment@1.1.0; arealbruk/forsuring/eutrofiering utelatt (EF-enheter matcher ikke)."
            ),
            "sourceRecordId": "src-agribalyse",
            "sourceFile": "sources/agribalyse/AGRIBALYSE3.2_Tableur produits alimentaires_PublieAOUT25.xlsx",
            "sheet": SHEET,
            "license": "Etalab Open License (attribusjon «Source ADEME, données AGRIBALYSE v3.2»).",
            "extractedBy": "packages/impact/scripts/extract-agribalyse-fallback.py",
            "contentHash": content_hash,
            "note": "Fransk/EU produksjonskontekst + proxy-produkt – sekundærkilde, lavere confidence enn P&N.",
        },
    }
    # Én rad per produkt, så en endring i kilden gir en lesbar diff.
    rows = ",\n".join("    " + json.dumps(p, ensure_ascii=False) for p in products)
    meta = json.dumps(snapshot["_meta"], ensure_ascii=False, indent=2).replace("\n", "\n  ")
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(f'{{\n  "_meta": {meta},\n  "products": [\n{rows}\n  ]\n}}\n')
    print(f"OK – skrev {len(products)} AGRIBALYSE-fallback-produkter til {os.path.relpath(OUT, REPO)}")
    print(f"   contentHash {content_hash}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
