#!/usr/bin/env python3
"""Trekker ut spredningen og de globale totalene fra Poore & Nemecek (2018), datasett S2.

Brukes bare av revisjonen av miljøskåringen (docs/scoring/miljorevisjon/), aldri av appen.

    pip install xlrd
    python3 -I packages/impact/scripts/extract-poore-nemecek-distribution.py \
        sources/poore-nemecek-2018-dataset-s2-results.xls docs/scoring/miljorevisjon/poore-nemecek-spredning.json
"""
import json
import sys

import xlrd

STATS = ["p5", "p10", "mean", "median", "p90", "p95"]
# Første kolonne i hver blokk på seks i «Results - Retail Weight».
BLOCKS = {"m2_land": 1, "kg_co2e": 7, "g_so2e": 19, "g_po4e": 25, "l_water": 31, "l_water_scarcity": 37}


def main(source: str, target: str) -> None:
    book = xlrd.open_workbook(source)
    retail = book.sheet_by_name("Results - Retail Weight")
    products = {}
    for index in range(3, retail.nrows):
        row = retail.row_values(index)
        if not row[0] or not isinstance(row[1], float):
            continue
        products[row[0]] = {
            unit: {stat: round(row[first + i], 4) for i, stat in enumerate(STATS)}
            for unit, first in BLOCKS.items()
        }
    totals = book.sheet_by_name("Results - Global Totals")
    tonnes, food_total, adjusted = {}, None, None
    for index in range(3, totals.nrows):
        row = totals.row_values(index)
        if str(row[0]).startswith("Food Total"):
            food_total = row
        elif row[0] == "Adjusted Total":
            adjusted = row
        elif food_total is None and isinstance(row[1], float):
            tonnes[row[0]] = row[1]
    result = {
        "_meta": {
            "source": "Poore & Nemecek (2018), datasett S2, arkene «Results - Retail Weight» og «Results - Global Totals»",
            "doi": "10.1126/science.aaq0216",
            "sourceRecordId": "src-poore-nemecek-2018",
            "extractedBy": "packages/impact/scripts/extract-poore-nemecek-distribution.py",
        },
        "products": products,
        "global": {
            "period": "2009–2011",
            "foodThousandTonnes": tonnes,
            # Gg = 1e6 kg, M ha = 1e10 m², km³ = 1e12 l.
            "total": {
                "kg_co2e": adjusted[5] * 1e6,
                "m2_land": adjusted[2] * 1e10,
                "g_so2e": adjusted[12] * 1e9,
                "g_po4e": adjusted[13] * 1e9,
                "l_water_scarcity": food_total[15] * 1e12,
            },
        },
    }
    with open(target, "w", encoding="utf-8") as handle:
        json.dump(result, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


main(sys.argv[1], sys.argv[2])
