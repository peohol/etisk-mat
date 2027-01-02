import type { StudyBasis } from "./basis";
import type { PooreNemecekSpread } from "./files";
import { median, percentile } from "./model";
import { WORLD_DIET, type ReferenceUnit } from "./world-diet";

/* Faste referanser for omregningen til poeng. De kommer fra kildene, ikke fra oppskriftene, så en skår endres ikke når
   det kommer nye oppskrifter. */

export interface References {
  /** Belastningen fra ett kilo gjennomsnittsmat. */
  perKg: Record<ReferenceUnit, number>;
  /** Beste og verste tidel av varegruppene. */
  limits: Record<ReferenceUnit, { low: number; high: number }>;
}

const REFERENCE_UNITS = Object.keys(WORLD_DIET.burden) as ReferenceUnit[];

/** Varegruppen i Poore & Nemecek som tallene til en vare kommer fra. */
export function productOf(
  perKg: StudyBasis["ingredients"][string]["perKg"],
  { products }: PooreNemecekSpread,
): string | undefined {
  const own = Object.entries(perKg).filter(([, figure]) => figure.source === "pn");
  if (own.length === 0) return undefined;
  return Object.entries(products).find(([, spread]) =>
    own.every(([unit, { value }]) => Math.abs(value - spread[unit]!.mean) <= 0.06),
  )?.[0];
}

export function referencesOf({ ingredients }: StudyBasis, spread: PooreNemecekSpread): References {
  // Økotoksisitet finnes ikke i Poore & Nemecek. Hver gruppe får medianen av tallene til varene våre i gruppen.
  const ecotox = new Map<string, number[]>();
  for (const { perKg } of Object.values(ingredients)) {
    const product = productOf(perKg, spread);
    if (product && perKg.ctue_ecotox)
      ecotox.set(product, [...(ecotox.get(product) ?? []), perKg.ctue_ecotox.value]);
  }
  const valuesOf = (unit: ReferenceUnit) =>
    unit === "ctue_ecotox"
      ? [...ecotox.values()].map(median)
      : Object.values(spread.products).map((product) => product[unit]!.mean);
  const each = <T>(of: (unit: ReferenceUnit) => T) =>
    Object.fromEntries(REFERENCE_UNITS.map((unit) => [unit, of(unit)])) as Record<ReferenceUnit, T>;
  return {
    perKg: each((unit) => (WORLD_DIET.burden[unit] / WORLD_DIET.grams) * 1000),
    limits: each((unit) => ({
      low: percentile(valuesOf(unit), 10),
      high: percentile(valuesOf(unit), 90),
    })),
  };
}
