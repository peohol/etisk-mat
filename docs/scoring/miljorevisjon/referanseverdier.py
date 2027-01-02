"""Referanseverdier for miljørevisjonen (#1146): belastningen fra verdens gjennomsnittlige kosthold.

Regnes to veier fra Poore & Nemecek (2018):
  A. nedenfra: mengden av hver vare i kostholdet (tabell S14) x snittet per kg (datasett S2, «Retail Weight»)
  B. ovenfra: verdens samlede belastning fra mat (datasett S2, «Global Totals») delt på folketallet
Økotoksisitet finnes bare i AGRIBALYSE og regnes bare nedenfra, med én vare per gruppe.

Kjøres fra repo-roten: python3 docs/scoring/miljorevisjon/referanseverdier.py   (krever xlrd og pdftotext)
"""

import json
import re
import subprocess

import xlrd

SUPPLEMENT = "sources/poore-nemecek-2018-supplementary-materials-revision1.pdf"
RESULTS = "sources/poore-nemecek-2018-dataset-s2-results.xls"
AGRIBALYSE = "packages/impact/src/fixtures/agribalyse-lca-fallback.json"

# Kostholdet totalt, siste linje i tabell S14.
DAY_KCAL, DAY_GRAMS = 2494, 1480
# Verdens folketall midt i perioden 2009–11, avrundet (FN).
PEOPLE = 6.92e9

NAMES = {
    "Beef (beef herd)": "Bovine Meat (beef herd)",
    "Beef (dairy herd)": "Bovine Meat (dairy herd)",
    "Berries": "Berries & Grapes",
    "Citrus": "Citrus Fruit",
    "Beer": "Barley (Beer)",
}
# Kolonnen «Mean» i «Results - Retail Weight».
MEAN = {"kg_co2e": 9, "m2_land": 3, "l_water_scarcity": 39, "g_so2e": 21, "g_po4e": 27}
# AGRIBALYSE-vare for hver gruppe i kostholdet (starten av navnet). Valgene er skjønn.
AGB = {
    "Beef (beef herd)": "Boeuf, entrecôte, crue",
    "Beef (dairy herd)": "Bœuf, steak haché 15% MG, cru",
    "Lamb & Mutton": "Agneau, épaule, crue",
    "Cheese": "Emmental ou emmenthal",
    "Pig Meat": "Porc, côte, crue",
    "Fish (farmed)": "Saumon, cru, élevage",
    "Crustaceans (farmed)": "Crevette, crue",
    "Poultry Meat": "Poulet, filet, sans peau, cru",
    "Eggs": "Oeuf, cru",
    "Tofu": "Tofu",
    "Groundnuts": "Cacahuète ou Arachide",
    "Other Pulses": "Haricot blanc, sec",
    "Nuts": "Amande (avec peau)",
    "Peas": "Pois cassé, sec",
    "Milk": "Lait entier, UHT",
    "Butter, Cream & Ghee": "Beurre à 82% MG, doux",
    "Soymilk": "Boisson au soja, nature",
    "Cassava": "Manioc, racine crue",
    "Rice": "Riz blanc, cru",
    "Oatmeal": "Flocon d'avoine",
    "Potatoes": "Pomme de terre, sans peau, crue",
    "Wheat & Rye (Bread)": "Farine de blé tendre ou froment T55",
    "Maize (Meal)": "Farine de maïs",
    "Palm Oil": "Huile de palme",
    "Soybean Oil": "Huile de soja",
    "Olive Oil": "Huile d'olive vierge extra",
    "Rapeseed Oil": "Huile de colza",
    "Sunflower Oil": "Huile de tournesol",
    "Tomatoes": "Tomate, crue",
    "Brassicas": "Chou blanc, cru",
    "Onions & Leeks": "Oignon, cru",
    "Root Vegetables": "Carotte, crue",
    "Other Vegetables": "Courgette, pulpe et peau, crue",
    "Berries": "Raisin blanc",
    "Bananas": "Banane, pulpe, crue",
    "Apples": "Pomme, pulpe et peau, crue",
    "Citrus": "Orange, pulpe, crue",
    "Other Fruit": "Pêche, pulpe et peau, crue",
    "Cane Sugar": "Sucre roux",
    "Beet Sugar": "Sucre blanc",
    "Beer": 'Bière "coeur de marché"',
}


def read_diet() -> dict[str, tuple[float, float]]:
    """Gram (retail weight) og kcal per person og dag for hver vare i tabell S14."""
    text = subprocess.run(
        ["pdftotext", "-layout", SUPPLEMENT, "-"], capture_output=True, text=True, check=True
    ).stdout
    table = text.split("Table S14")[1].split("For the USA")[0]
    row = re.compile(r"^(\S.*?)\s{2,}([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)")
    rows = (row.match(line) for line in table.splitlines())
    diet = {m[1].strip(): (float(m[3]), float(m[4])) for m in rows if m}
    assert diet.pop("Total") == (DAY_GRAMS, DAY_KCAL)
    return diet


def from_below(diet, per_kg):
    """Sum over varene som har tall: (belastning per dag, gram dekket, kcal dekket)."""
    used = [(*diet[name], value) for name, value in per_kg.items() if name in diet]
    return (
        sum(grams / 1000 * value for grams, _, value in used),
        sum(grams for grams, _, _ in used),
        sum(kcal for _, kcal, _ in used),
    )


def main() -> None:
    diet = read_diet()
    book = xlrd.open_workbook(RESULTS)
    retail = book.sheet_by_name("Results - Retail Weight")
    rows = {retail.cell_value(r, 0): retail.row_values(r) for r in range(3, 46)}
    totals = book.sheet_by_name("Results - Global Totals")
    adjusted, food = totals.row_values(64), totals.row_values(58)
    world = {
        "kg_co2e": adjusted[5] * 1e6,
        "m2_land": adjusted[2] * 1e10,
        "l_water_scarcity": food[15] * 1e12,
        "g_so2e": adjusted[12] * 1e9,
        "g_po4e": adjusted[13] * 1e9,
    }
    # Beite som kilden legger til fra FAOSTAT. Det er ikke med i tallene per vare.
    extra_pasture = totals.cell_value(60, 4) * 1e10
    person_days = PEOPLE * 365

    def show(unit, day, grams, kcal):
        full = day * DAY_KCAL / kcal
        line = f"{unit:17} dekket {day:9.2f} ({grams:.0f} g, {kcal:.0f} kcal)  hele dagen {full:9.2f}"
        print(line, f" per kg {day / grams * 1000:9.2f}  per 1000 kcal {day / kcal * 1000:9.2f}", end="")

    for unit, column in MEAN.items():
        per_kg = {n: rows[NAMES.get(n, n)][column] for n in diet if NAMES.get(n, n) in rows}
        show(unit, *from_below(diet, per_kg))
        print(f"  ovenfra, hele dagen {world[unit] / person_days:9.2f}")
    print(f"{'m2_land':17} ovenfra uten beite fra FAOSTAT {(world['m2_land'] - extra_pasture) / person_days:9.2f}")

    products = json.load(open(AGRIBALYSE, encoding="utf8"))["products"]
    chosen = {n: next(p for p in products if p["product"].startswith(q)) for n, q in AGB.items()}
    for unit, key, factor in (
        ("ctue_ecotox", "ctuePerKg", 1),
        ("vann, AGRIBALYSE", "m3WaterScarcityPerKg", 1000),
    ):
        show(unit, *from_below(diet, {n: p[key] * factor for n, p in chosen.items()}))
        print()


if __name__ == "__main__":
    main()
