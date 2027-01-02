#!/usr/bin/env python3
"""Analyse til miljørevisjonen (docs/scoring/miljorevisjon/norske-data.md). Endrer ingen data.

Leser Poore & Nemecek S2 (sources/) og overslagene i norske-data.json, og skriver tabellene i
rapporten som Markdown: hva appens delskårer blir med gjennomsnitt, median og norske overslag.

Kjør: pip install xlrd && python3 packages/impact/scripts/analyser-norske-miljodata.py
"""
import json
import math
import statistics
from pathlib import Path

import xlrd  # type: ignore

REPO = Path(__file__).resolve().parents[3]
XLS = REPO / "sources" / "poore-nemecek-2018-dataset-s2-results.xls"
DATA = REPO / "docs" / "scoring" / "miljorevisjon" / "norske-data.json"

# Første kolonne per indikator (rekkefølge: 5., 10., gjennomsnitt, median, 90., 95. persentil),
# og formelen i environment@1.x: 100 - poeng * log2(1 + verdi / skala), avgrenset til 0-100.
INDICATORS = {
    "klima": (7, 20, 1),
    "areal": (1, 16, 1),
    "forsuring": (19, 15, 10),
    "eutrofiering": (25, 15, 10),
    "vann": (37, 16, 1000),
}
P5, MEAN, MEDIAN = 0, 2, 3


def points(indicator: str, value: float) -> float:
    _, per_doubling, scale = INDICATORS[indicator]
    return max(0.0, min(100.0, 100 - per_doubling * math.log2(1 + max(0.0, value) / scale)))


def read_products() -> dict[str, dict[str, list[float]]]:
    sheet = xlrd.open_workbook(str(XLS)).sheet_by_name("Results - Retail Weight")
    products = {}
    for index in range(3, sheet.nrows):
        row = sheet.row_values(index)
        try:
            products[row[0].strip()] = {
                name: [float(cell) for cell in row[start : start + 6]]
                for name, (start, _, _) in INDICATORS.items()
            }
        except ValueError:
            continue  # overskrifter og fotnoter
    return products


def ranks(values: list[float]) -> list[float]:
    ordered = sorted(values)
    return [ordered.index(v) + (ordered.count(v) - 1) / 2 for v in values]


def main() -> None:
    products = read_products()
    print(f"## Gjennomsnitt mot median ({len(products)} kategorier)\n")
    print("| Delskår | Poeng, gj.snitt | Poeng, median | Endring, snitt | Største endring | Rangsamsvar |")
    print("|---|---|---|---|---|---|")
    for name in INDICATORS:
        mean = [points(name, p[name][MEAN]) for p in products.values()]
        median = [points(name, p[name][MEDIAN]) for p in products.values()]
        change = {key: b - a for key, a, b in zip(products, mean, median)}
        top = max(change, key=lambda key: abs(change[key]))
        rho = statistics.correlation(ranks(mean), ranks(median))
        print(
            f"| {name} | {statistics.mean(mean):.0f} | {statistics.mean(median):.0f} "
            f"| {statistics.mean(change.values()):+.0f} | {top} {change[top]:+.0f} | {rho:.2f} |"
        )

    print("\n## Klima, norsk overslag mot Poore & Nemecek\n")
    print("| Kategori | P&N 5. pers. | Median | Gj.snitt | Norsk (spenn) | Klimapoeng: snitt / median / norsk |")
    print("|---|---|---|---|---|---|")
    for category, estimate in json.loads(DATA.read_text("utf-8"))["harmonizedClimate"].items():
        if category.startswith("_"):
            continue
        row = products[category]["klima"]
        low, high = estimate["low"], estimate["high"]
        span = f" ({low}–{high})" if low is not None and high is not None else ""
        scores = [points("klima", v) for v in (row[MEAN], row[MEDIAN], estimate["value"])]
        print(
            f"| {category} | {row[P5]:.1f} | {row[MEDIAN]:.1f} | {row[MEAN]:.1f} "
            f"| {estimate['value']}{span} | {' / '.join(f'{s:.0f}' for s in scores)} |"
        )


if __name__ == "__main__":
    main()
