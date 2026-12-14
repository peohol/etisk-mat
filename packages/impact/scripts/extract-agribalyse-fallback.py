#!/usr/bin/env python3
"""Trekker ut AGRIBALYSE v3.2 LCA-tall som SEKUNDÆRKILDE-fallback (ADR 0107) for de
korpus-ingrediensene Poore & Nemecek IKKE har en forsvarlig produktkategori for (f.eks. avokado,
oliven, paprika, krydderpulver, eddik). Skriver et committet, kildebelagt snapshot til
../src/fixtures/agribalyse-lca-fallback.json.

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
PRODUCT_COL = 4   # «Nom du Produit en Français»
CLIMATE_COL = 13  # «Changement climatique» (kg CO2 eq/kg)
ECOTOX_COL = 24   # «Écotoxicité ... eau douce» (CTUe/kg)
WATER_COL = 26    # «Épuisement des ressources eau» (m3 depriv./kg, AWARE)

# AGRIBALYSE-produktene vi henter (= `product` i AGRIBALYSE_FALLBACK_SELECTION i TS). Kuratert: hvert
# navn er menneskelig valgt som beste tilgjengelige proxy for en norsk korpus-ingrediens uten P&N.
PRODUCTS = [
    "Avocat, pulpe, cru",
    "Levure chimique ou Poudre à lever",
    "Harissa (sauce condimentaire)",
    "Vinaigre de cidre",
    "Vinaigre",
    "Vinaigre balsamique",
    "Ail séché, poudre",
    "Piment, cru",
    "Coriandre, fraiche",
    "Mayonnaise (70% MG min.)",
    "Bicarbonate de soude",
    "Olives vertes, fourrées ou farcies (anchois, poivrons, etc.)",
    "Poivron, vert, jaune ou rouge, cru",
    "Sucre blanc",
]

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
    by_name: dict[str, tuple[float, float, float]] = {}
    for i, row in enumerate(sh.iter_rows(values_only=True)):
        if i < HEADER_ROWS:
            continue
        name = row[PRODUCT_COL]
        clim, ecotox, water = row[CLIMATE_COL], row[ECOTOX_COL], row[WATER_COL]
        if isinstance(name, str) and all(isinstance(v, (int, float)) for v in (clim, ecotox, water)):
            by_name[name.strip()] = (float(clim), float(ecotox), float(water))

    products = []
    failures = []
    for name in PRODUCTS:
        got = by_name.get(name)
        if got is None:
            failures.append(f"  MANGLER «{name}» i kilden")
            continue
        clim, ecotox, water = got
        exp = GROUND_TRUTH.get(name)
        if exp is not None:
            for label, g, e in (("climate", clim, exp[0]), ("ecotox", ecotox, exp[1]), ("water", water, exp[2])):
                if abs(g - e) > max(0.01, abs(e) * 0.02):
                    failures.append(f"  AVVIK «{name}» {label}: kilde {g}, fasit {e}")
        products.append(
            {
                "product": name,
                "kgCo2ePerKg": round_sig(clim),
                "ctuePerKg": round_sig(ecotox),
                "m3WaterScarcityPerKg": round_sig(water),
            }
        )

    if failures:
        print("AGRIBALYSE-fallback AVVIKER fra kilden / mangler rader:")
        print("\n".join(failures))
        return 1

    products.sort(key=lambda p: p["product"])
    payload_products = json.dumps(products, ensure_ascii=False, sort_keys=True)
    content_hash = "sha256:" + hashlib.sha256(payload_products.encode("utf-8")).hexdigest()
    snapshot = {
        "_meta": {
            "description": (
                "AGRIBALYSE v3.2 «Synthese» (EF 3.1) – sekundærkilde-fallback for korpus-ingredienser "
                "uten Poore & Nemecek-kategori. Klimagass (kg CO2e/kg), ferskvanns-økotoksisitet "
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
        "products": products,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(snapshot, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"OK – skrev {len(products)} AGRIBALYSE-fallback-produkter til {os.path.relpath(OUT, REPO)}")
    print(f"   contentHash {content_hash}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
