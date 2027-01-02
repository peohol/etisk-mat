import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { StudyBasis, StudyDish } from "./basis";

/* De committede filene revisjonen leser. */

export const STUDY_DIR = fileURLToPath(
  new URL("../../../../../docs/scoring/miljorevisjon/", import.meta.url),
);
const read = (name: string): unknown => JSON.parse(readFileSync(`${STUDY_DIR}${name}`, "utf8"));

const ReferenceFile = z.object({
  dishes: z.array(StudyDish.omit({ onSite: true, app: true })),
});
/** Referanserettene, valgt før resultatene ble regnet ut. */
export const readReferenceDishes = (): StudyDish[] =>
  ReferenceFile.parse(read("utvalg.json")).dishes.map((dish) => ({
    ...dish,
    onSite: false,
    app: null,
  }));

export const readBasis = (): StudyBasis => StudyBasis.parse(read("grunnlag.json"));

const Spread = z.object({
  p5: z.number(),
  p10: z.number(),
  mean: z.number(),
  median: z.number(),
  p90: z.number(),
  p95: z.number(),
});
const PooreNemecekSpread = z.object({
  products: z.record(z.string(), z.record(z.string(), Spread)),
  global: z.object({
    foodThousandTonnes: z.record(z.string(), z.number()),
    total: z.record(z.string(), z.number()),
  }),
});
export type PooreNemecekSpread = z.infer<typeof PooreNemecekSpread>;
/** Spredningen mellom produsenter og de globale totalene i Poore & Nemecek (2018). */
export const readPooreNemecekSpread = (): PooreNemecekSpread =>
  PooreNemecekSpread.parse(read("poore-nemecek-spredning.json"));

const AgribalyseRows = z.object({
  ingredients: z.record(z.string(), z.object({ kgCo2ePerKg: z.number(), litresPerKg: z.number() })),
});
export type AgribalyseRows = z.infer<typeof AgribalyseRows>["ingredients"];
/** AGRIBALYSE-raden bak økotoksisiteten til hver vare, med radens klima og vann. */
export const readAgribalyseRows = (): AgribalyseRows =>
  AgribalyseRows.parse(read("agribalyse-rader.json")).ingredients;

const NorwegianFigure = z.object({ value: z.number(), low: z.number(), high: z.number() });
export type NorwegianClimate = Record<string, z.infer<typeof NorwegianFigure>>;
/** Kunnskaps norske overslag, kg CO₂e per kg spiselig vare i butikk, etter varegruppe i Poore & Nemecek. */
export const readNorwegianClimate = (): NorwegianClimate => {
  const { _note, ...groups } = z
    .object({ harmonizedClimate: z.record(z.string(), z.unknown()) })
    .parse(read("norske-data.json")).harmonizedClimate;
  return z.record(z.string(), NorwegianFigure).parse(groups);
};
