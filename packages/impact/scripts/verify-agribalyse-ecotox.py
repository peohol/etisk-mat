#!/usr/bin/env python3
"""Verifiserer (ADR 0074-oppfølging) at de inline AGRIBALYSE-økotoksisitetsverdiene i
packages/impact/src/index.ts (ECOTOX_ROWS) stemmer med den godkjente kildefilen.

Leser den lokalt opplastede, godkjente AGRIBALYSE v3.2-filen (src-agribalyse), arket «Synthese»,
kolonnen «CTUe/kg de produit» (Écotoxicité eau douce, EF 3.1), og sammenligner mot de forventede
verdiene under. Ingen nettverk. Verdiene transkriberes inline i index.ts (samme mønster som de
opprinnelige radene); dette skriptet er reproduserbarhets-/provenansgaten.

Kjør (engangs/ved endring):
    pip install openpyxl
    python3 packages/impact/scripts/verify-agribalyse-ecotox.py
"""
import os
import sys

try:
    import openpyxl  # type: ignore
except ImportError:
    sys.exit("Mangler openpyxl. Kjør: pip install openpyxl")

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
XLSX = os.path.join(REPO, "sources", "agribalyse", "AGRIBALYSE3.2_Tableur produits alimentaires_PublieAOUT25.xlsx")

PRODUCT_COL = 4  # «Nom du Produit en Français»
CTUE_COL = 24  # «CTUe/kg de produit» (Écotoxicité eau douce, EF 3.1)
HEADER_ROWS = 3

# Forventede CTUe/kg per AGRIBALYSE-produkt (= agbName i ECOTOX_ROWS). Kuratert + korpus-utvidelse.
EXPECTED = {
    "Lentille, sèche": 139,
    "Carotte, crue": 18.2,
    "Tofu, nature": 6.34,
    "Huile de colza": 47.2,
    "Saumon, cru, élevage": 102,
    "Flocon d'avoine": 12.5,
    "Oeuf, cru": 61.4,
    "Oignon, cru": 5.57,
    "Ail, cru": 5.05,
    "Tomate, pelée, appertisée, égouttée": 9.76,
    "Tomate, concentré, appertisé": 17.0,
    "Huile d'olive vierge extra": 72.4,
    "Farine de blé tendre ou froment T65": 13.4,
    "Lait demi-écrémé, UHT": 14.4,
    "Parmesan": 73.4,
    "Gouda": 72.1,
    "Pâtes sèches standard, crues": 14.1,
    "Escalope végétale ou steak à base de soja": 42.7,
    "Miso": 19.0,
    "Courgette, pulpe et peau, crue": 4.58,
    "Pomme de terre, sans peau, crue": 5.71,
}


def main() -> int:
    wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
    sh = wb["Synthese"]
    byname: dict[str, float] = {}
    for i, row in enumerate(sh.iter_rows(values_only=True)):
        if i < HEADER_ROWS:
            continue
        name, ctue = row[PRODUCT_COL], row[CTUE_COL]
        if isinstance(name, str) and isinstance(ctue, (int, float)):
            byname[name.strip()] = float(ctue)

    failures = []
    for product, expected in EXPECTED.items():
        got = byname.get(product)
        if got is None:
            failures.append(f"  MANGLER «{product}» i kilden")
        elif abs(got - expected) > max(0.1, abs(expected) * 0.02):
            failures.append(f"  AVVIK «{product}»: kilde {got}, inline {expected}")
    if failures:
        print("AGRIBALYSE-økotoksisitet AVVIKER fra kilden:")
        print("\n".join(failures))
        return 1
    print(f"OK – {len(EXPECTED)} AGRIBALYSE-økotoksisitetsverdier stemmer med kilden.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
