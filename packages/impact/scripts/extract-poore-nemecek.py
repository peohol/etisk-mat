#!/usr/bin/env python3
"""Engangs-/dokumentasjonsskript (ADR 0074): trekker ut Poore & Nemecek (2018) datasett S2,
arket «Results - Retail Weight», kolonnen «Mean» for de fem miljøindikatorene vi bruker, og
skriver et committet, kildebelagt snapshot til ../src/fixtures/poore-nemecek-retail-weight.json.

Gjør INGEN nettverkskall – leser den lokalt opplastede, godkjente kildefilen i sources/
(src-poore-nemecek-2018; se docs/source-policy/reviews/poore-nemecek-2018.md). Resultatet (JSON)
er det committede artefaktet; web/worker leser aldri .xls-en i runtime.

Kjør (engangs):
    pip install xlrd
    python3 packages/impact/scripts/extract-poore-nemecek.py

Kolonnekartet (arket har 6 underkolonner per indikator: 5th/10th/Mean/Median/90th/95th):
    Land Use (m2/FU) ............... Mean = kol 3
    GHG (kg CO2eq/FU, IPCC 2013) ... Mean = kol 9
    Acidifying (g SO2eq/FU) ........ Mean = kol 21
    Eutrophying (g PO43-eq/FU) ..... Mean = kol 27
    Stress-Weighted Water (L/FU) ... Mean = kol 39

GROUND TRUTH: uttrekket må reprodusere de håndtranskriberte verdiene i impact-pakken (de fem
opprinnelige radene) eksakt – ellers avbrytes skriptet.
"""
import hashlib
import json
import os
import sys

try:
    import xlrd  # type: ignore
except ImportError:
    sys.exit("Mangler xlrd. Kjør: pip install xlrd")

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
XLS = os.path.join(REPO, "sources", "poore-nemecek-2018-dataset-s2-results.xls")
OUT = os.path.join(HERE, "..", "src", "fixtures", "poore-nemecek-retail-weight.json")

SHEET = "Results - Retail Weight"
# Mean-kolonnene (0-indeksert) for hver indikator.
COLS = {
    "m2LandPerKg": 3,
    "kgCo2ePerKg": 9,
    "gSo2ePerKg": 21,
    "gPo4ePerKg": 27,
    "lWaterScarcityPerKg": 39,
}

# Håndtranskriberte fasitverdier (fra impact-pakken før uttrekket) – verifiserer kolonnekartet.
GROUND_TRUTH = {
    "Other Pulses": (1.79, 15.57, 22.07, 17.08, 22477.4),
    "Root Vegetables": (0.43, 0.33, 2.9, 1.61, 929.2),
    "Tofu": (3.16, 3.52, 6.7, 6.16, 5113.2),
    "Rapeseed Oil": (3.77, 10.63, 28.51, 19.19, 10593.7),
    "Fish (farmed)": (13.63, 8.41, 65.91, 235.12, 41572.2),
    "Oatmeal": (2.48, 7.6, 10.68, 11.23, 18786.2),
    "Eggs": (4.67, 6.27, 53.67, 21.76, 17982.7),
}


def main() -> int:
    wb = xlrd.open_workbook(XLS)
    sh = wb.sheet_by_name(SHEET)
    products = []
    for r in range(3, sh.nrows):  # rad 0–2 er topptekst/grupper/underkolonner
        name = sh.cell_value(r, 0)
        if not isinstance(name, str) or not name.strip() or name.strip().startswith("Note"):
            continue
        metrics = {}
        ok = True
        for key, col in COLS.items():
            val = sh.cell_value(r, col)
            if not isinstance(val, (int, float)):
                ok = False
                break
            metrics[key] = round(float(val), 4)
        if not ok:
            continue
        products.append({"product": name.strip(), **metrics})

    byname = {p["product"]: p for p in products}
    for prod, expected in GROUND_TRUTH.items():
        p = byname.get(prod)
        if p is None:
            sys.exit(f"GROUND TRUTH: fant ikke «{prod}» i uttrekket.")
        got = (p["kgCo2ePerKg"], p["m2LandPerKg"], p["gSo2ePerKg"], p["gPo4ePerKg"], p["lWaterScarcityPerKg"])
        co2, land, so2, po4, water = expected
        want = (co2, land, so2, po4, water)
        for g, w in zip(got, want):
            if abs(g - w) > max(0.01, abs(w) * 0.005):
                sys.exit(f"GROUND TRUTH MISMATCH for «{prod}»: fikk {got}, forventet {want}")

    # Reproduserbar hash over den kanoniske produktlista (sortert nøkler).
    canonical = json.dumps(products, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()

    snapshot = {
        "_meta": {
            "description": "Poore & Nemecek (2018) datasett S2, «Results - Retail Weight», kolonnen «Mean». "
            "Per-kg globale snitt for fem miljøindikatorer. Kontrollert, kildebelagt snapshot – ikke en fullimport av hele datasettet.",
            "sourceRecordId": "src-poore-nemecek-2018",
            "sourceFile": "sources/poore-nemecek-2018-dataset-s2-results.xls",
            "sheet": SHEET,
            "column": "Mean",
            "doi": "10.1126/science.aaq0216",
            "license": "Faktatall gjengitt med kildehenvisning (DOI 10.1126/science.aaq0216).",
            "extractedBy": "packages/impact/scripts/extract-poore-nemecek.py",
            "contentHash": f"sha256:{digest}",
            "note": "Globale snitt; norsk produksjons-/transport-/sesongkontekst må vurderes per vare.",
        },
        "products": products,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(snapshot, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"Skrev {len(products)} P&N-produktkategorier til {os.path.relpath(OUT, REPO)} (hash sha256:{digest[:12]}…).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
