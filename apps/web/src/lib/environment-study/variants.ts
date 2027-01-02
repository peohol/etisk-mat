import type { StudyBasis, StudyDish, StudyIngredient, StudyUnit } from "./basis";
import type { AgribalyseRows, NorwegianClimate, PooreNemecekSpread } from "./files";
import { productOf } from "./references";
import { WORLD_DIET, type ReferenceUnit } from "./world-diet";

/* Andre valg av miljødata, med samme oppskrifter. Viser hvor mye dataene betyr ved siden av metoden. */

export interface DataVariant {
  label: string;
  basis: StudyBasis;
  /** Referansene må være målt likt som varene. */
  worldBurden?: Record<ReferenceUnit, number>;
}

type Change = (ingredient: StudyIngredient, id: string) => StudyIngredient;

const changed = (basis: StudyBasis, change: Change): StudyBasis => ({
  ...basis,
  ingredients: Object.fromEntries(
    Object.entries(basis.ingredients).map(([id, ingredient]) => [id, change(ingredient, id)]),
  ),
});

const mapFigures = (
  ingredient: StudyIngredient,
  of: (unit: StudyUnit, value: number, source: string) => number | undefined,
): StudyIngredient => ({
  ...ingredient,
  perKg: Object.fromEntries(
    Object.entries(ingredient.perKg).flatMap(([unit, figure]) => {
      const value = of(unit as StudyUnit, figure.value, figure.source);
      return value === undefined ? [] : [[unit, { ...figure, value }]];
    }),
  ),
});

/** Energien i tørre belgvekster, og grensen for at varen er kokt eller hermetisk. */
const DRY_PULSE_KCAL = 270;
const COOKED_PULSE_KCAL = 200;
const PULSE_LAND = 15.57;

/** Rettelsene rapporten foreslår. */
export const CORRECTED = "Alle tre rettelsene (vann fra Poore & Nemecek)";
export const NORWEGIAN_CLIMATE = "Norsk klima for dyrevarer";

/** Poengene for «moderat» i avskogingsrubrikken (ADR 0044). */
const MODERATE_DEFORESTATION_RISK = 55;

/** Vannet i verdens kosthold (dekket del) med tallene i AGRIBALYSE (Kunnskap: 4 800 L-ekv. for 2 494 kcal). */
const AGRIBALYSE_WATER = (4800 * WORLD_DIET.kcal) / 2494;

const onlyPooreNemecekWater: Change = (ingredient) =>
  mapFigures(ingredient, (unit, value, source) =>
    unit === "l_water_scarcity" && source === "agb" ? undefined : value,
  );
/** Belastningen fra tørre belgvekster fordeles på vannet de har trukket til seg. */
const dryPulses: Change = (ingredient) => {
  const kcal = ingredient.per100g.kcal ?? DRY_PULSE_KCAL;
  const cooked =
    Math.abs((ingredient.perKg.m2_land?.value ?? 0) - PULSE_LAND) < 0.01 &&
    kcal < COOKED_PULSE_KCAL;
  return cooked
    ? mapFigures(ingredient, (_, value, source) =>
        source === "pn" ? (value * kcal) / DRY_PULSE_KCAL : value,
      )
    : ingredient;
};
/** Vekten av kokte belgvekster for hver vektdel tørre (Kunnskap). */
const COOKED_PER_DRY = 2.5;
/** De samme rettene med hermetiske belgvekster i stedet for tørre. Maten og belastningen er lik, bare vekten er høyere. */
export function withCannedPulses(basis: StudyBasis, dishes: readonly StudyDish[]) {
  const dry = new Set(
    Object.entries(basis.ingredients)
      .filter(
        ([, { perKg, per100g }]) =>
          perKg.m2_land?.value === PULSE_LAND && (per100g.kcal ?? 0) >= COOKED_PULSE_KCAL,
      )
      .map(([id]) => id),
  );
  const thinner = (values: Readonly<Record<string, number>>) =>
    Object.fromEntries(Object.entries(values).map(([unit, v]) => [unit, v / COOKED_PER_DRY]));
  return {
    basis: changed(basis, (ingredient, id) =>
      dry.has(id)
        ? {
            ...mapFigures(ingredient, (unit, value) =>
              unit === "biodiversity_risk" ? value : value / COOKED_PER_DRY,
            ),
            per100g: thinner(ingredient.per100g),
          }
        : ingredient,
    ),
    pairs: dishes
      .filter(({ lines }) => lines.some(({ ingredientId }) => dry.has(ingredientId)))
      .map((dish) => ({
        dish,
        canned: {
          ...dish,
          lines: dish.lines.map((line) =>
            dry.has(line.ingredientId) ? { ...line, grams: line.grams * COOKED_PER_DRY } : line,
          ),
        },
      })),
  };
}
const stockAsWater: Change = (ingredient) =>
  /kraft$/i.test(ingredient.name) ? { ...ingredient, notApplicable: true } : ingredient;

export function dataVariants(
  basis: StudyBasis,
  spread: PooreNemecekSpread,
  agribalyse: AgribalyseRows,
  norwegian: NorwegianClimate,
): DataVariant[] {
  const product = (ingredient: StudyIngredient) => productOf(ingredient.perKg, spread) ?? "";
  const producers =
    (at: "median" | "p10" | "p90"): Change =>
    (ingredient) =>
      mapFigures(ingredient, (unit, value, source) =>
        source === "pn" ? spread.products[product(ingredient)]![unit]![at] : value,
      );
  const norwegianClimate =
    (at: "value" | "low" | "high"): Change =>
    (ingredient) =>
      mapFigures(ingredient, (unit, value, source) =>
        unit === "kg_co2e" && source === "pn"
          ? (norwegian[product(ingredient)]?.[at] ?? value)
          : value,
      );
  const moderateBeef: Change = (ingredient) =>
    product(ingredient).startsWith("Bovine Meat")
      ? mapFigures(ingredient, (unit, value) =>
          unit === "biodiversity_risk" ? MODERATE_DEFORESTATION_RISK : value,
        )
      : ingredient;
  return [
    {
      label: "Vann bare fra Poore & Nemecek (mangler ellers)",
      basis: changed(basis, onlyPooreNemecekWater),
    },
    {
      label: "Vann bare fra AGRIBALYSE",
      basis: changed(basis, (ingredient, id) => {
        const litres = agribalyse[id]?.litresPerKg;
        const rest = mapFigures(ingredient, (unit, value) =>
          unit === "l_water_scarcity" ? undefined : value,
        );
        return litres === undefined || ingredient.notApplicable
          ? rest
          : {
              ...rest,
              perKg: {
                ...rest.perKg,
                l_water_scarcity: { value: Math.max(0, litres), source: "agb" },
              },
            };
      }),
      worldBurden: { ...WORLD_DIET.burden, l_water_scarcity: AGRIBALYSE_WATER },
    },
    { label: "Hermetiske belgvekster regnet som tørre", basis: changed(basis, dryPulses) },
    { label: "Kraft regnet som vann", basis: changed(basis, stockAsWater) },
    {
      label: CORRECTED,
      basis: changed(basis, (ingredient, id) =>
        stockAsWater(dryPulses(onlyPooreNemecekWater(ingredient, id), id), id),
      ),
    },
    {
      label: "Medianen for vann, snittet for resten",
      basis: changed(basis, (ingredient) =>
        mapFigures(ingredient, (unit, value, source) =>
          unit === "l_water_scarcity" && source === "pn"
            ? spread.products[product(ingredient)]![unit]!.median
            : value,
        ),
      ),
    },
    {
      label: "Medianprodusenten i stedet for snittet",
      basis: changed(basis, producers("median")),
    },
    { label: "Beste tidel av produsentene", basis: changed(basis, producers("p10")) },
    { label: "Verste tidel av produsentene", basis: changed(basis, producers("p90")) },
    { label: NORWEGIAN_CLIMATE, basis: changed(basis, norwegianClimate("value")) },
    {
      label: "Norsk klima for dyrevarer, lavest i spennet",
      basis: changed(basis, norwegianClimate("low")),
    },
    {
      label: "Norsk klima for dyrevarer, høyest i spennet",
      basis: changed(basis, norwegianClimate("high")),
    },
    { label: "Moderat avskogingsrisiko for storfe", basis: changed(basis, moderateBeef) },
  ];
}
