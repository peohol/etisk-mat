import { z } from "zod";
import { IsoDateTime } from "@etisk-mat/domain";
import weightsJson from "../fixtures/usda-sr-legacy-weights.json";
import { computeSnapshotHash } from "../snapshotHash";
import { USDA_SOURCE_RECORD_ID } from "./usdaTable";

/**
 * Vektene USDA oppgir for husholdningsmål («1 small = 70 g»), bare for matvarene `USDA_WEIGHT_FOOD_IDS` nevner. Fila lages
 * av `import-usda-weights` og endres aldri for hånd.
 */
export const UsdaWeightDataset = z
  .object({
    _meta: z.object({
      description: z.string().min(1),
      sourceRecordId: z.literal(USDA_SOURCE_RECORD_ID),
      sourceFile: z.string().min(1),
      retrievedAt: IsoDateTime,
      contentHash: z.string().regex(/^sha256:[0-9a-f]{64}$/),
    }),
    foods: z.array(
      z.object({
        fdcId: z.string().regex(/^\d{1,10}$/),
        description: z.string().min(1),
        /** Alle målene matvaren har, med USDAs egne ord. */
        measures: z
          .array(
            z.object({
              amount: z.number().positive(),
              measure: z.string().min(1),
              grams: z.number().positive(),
            }),
          )
          .min(1),
      }),
    ),
  })
  .refine(({ _meta, foods }) => computeSnapshotHash(foods) === _meta.contentHash, {
    message: "Fila er endret etter at den ble laget av import-usda-weights.",
  });
export type UsdaWeightDataset = z.infer<typeof UsdaWeightDataset>;

export const usdaWeights: UsdaWeightDataset = UsdaWeightDataset.parse(weightsJson);

/** Målet hos USDA, med gram for ett. Kaster når matvaren eller målet ikke finnes, så en skrivefeil aldri blir et tall. */
export function usdaMeasure(fdcId: string, measure: string): { grams: number; foodName: string } {
  const food = usdaWeights.foods.find((item) => item.fdcId === fdcId);
  const matches = food?.measures.filter((item) => item.measure === measure) ?? [];
  const [match] = matches;
  if (!food || !match || matches.length > 1) {
    throw new Error(`USDA har ikke nettopp ett mål «${measure}» for matvare ${fdcId}.`);
  }
  return { grams: match.grams / match.amount, foodName: food.description };
}
