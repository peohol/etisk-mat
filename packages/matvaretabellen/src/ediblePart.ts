import { z } from "zod";
import { IsoDateTime } from "@etisk-mat/domain";
import type { ApiFood } from "./api";
import {
  MATVARETABELLEN_FOODS_ENDPOINT,
  MATVARETABELLEN_PUBLISHER,
  MATVARETABELLEN_SOURCE_RECORD_ID,
  MATVARETABELLEN_TITLE,
} from "./sourceInfo";
import tableJson from "./fixtures/matvaretabellen-edible-part.json";

/**
 * Spiselig andel av hel vare per matvarekode (Matvaretabellens `ediblePart`, issue #645). Tabellen er et
 * versjonert uttrekk av dette ene feltet for alle matvarene i API-et, så den dekker korpuset, radene i
 * databasen (ADR 0185) og matvarer som hentes senere, uten at lagrede rader må skrives om. Den lages av
 * `pnpm --filter @etisk-mat/matvaretabellen acquire-edible-part` og redigeres aldri for hånd.
 */
export const EdiblePartTable = z
  .object({
    _meta: z.object({
      sourceRecordId: z.literal(MATVARETABELLEN_SOURCE_RECORD_ID),
      endpoint: z.literal(MATVARETABELLEN_FOODS_ENDPOINT),
      attribution: z.string().min(1),
      retrievedAt: IsoDateTime,
      /** Matvarer i API-et uten oppgitt andel. De mangler i `foods`. */
      foodsWithoutValue: z.array(z.string().min(1)),
      /** Beskrivelsen av hver kildekode i `foods`. */
      sourceCodes: z.record(z.string(), z.string().min(1)),
    }),
    /** Matvarekode → prosent og kildekode. */
    foods: z.record(
      z.string().min(1),
      z.object({
        percent: z.number().positive().max(100),
        sourceId: z.string().min(1),
        /** Samme vare med skinnet på, når denne raden er uten skinn. Butikken selger varen med skinn. */
        withSkinFoodId: z.string().min(1).optional(),
      }),
    ),
  })
  .superRefine((table, ctx) => {
    for (const [foodId, { percent, sourceId, withSkinFoodId }] of Object.entries(table.foods)) {
      const withSkin = withSkinFoodId === undefined ? undefined : table.foods[withSkinFoodId];
      if (withSkinFoodId !== undefined && !isWithSkin(percent, withSkin?.percent)) {
        ctx.addIssue({
          code: "custom",
          message: `Matvare ${foodId} viser til «${withSkinFoodId}», som ikke er samme vare med skinn.`,
        });
      }
      if (table._meta.sourceCodes[sourceId] === undefined) {
        ctx.addIssue({
          code: "custom",
          message: `Kildekoden «${sourceId}» (matvare ${foodId}) mangler beskrivelse.`,
        });
      }
    }
  });
export type EdiblePartTable = z.infer<typeof EdiblePartTable>;

/**
 * Kan prosentene gjelde samme vare uten og med skinn? Skinnet regnes som spiselig på raden med skinn, så
 * andelen er høyere der, og begge har noe som ikke spises (bein).
 */
const isWithSkin = (withoutSkin: number, withSkin: number | undefined): boolean =>
  withSkin !== undefined && withoutSkin < withSkin && withSkin < 100;

/** «Kylling, hel, uten skinn, rå» og «Kylling, hel, med skinn, rå» er samme vare. */
const WITHOUT_SKIN = /(?<!\p{L})uten skinn(?!\p{L})/iu;

/** Bygger tabellen fra API-svaret. Kaster når en kildekode mangler beskrivelse. */
export function buildEdiblePartTable(
  foods: readonly Pick<ApiFood, "foodId" | "foodName" | "ediblePart">[],
  sourceDescriptions: ReadonlyMap<string, string>,
  retrievedAt: string,
): EdiblePartTable {
  const sorted = [...foods].sort((a, b) => a.foodId.localeCompare(b.foodId, "en"));
  const parts: EdiblePartTable["foods"] = {};
  const foodsWithoutValue: string[] = [];
  const sourceIds = new Set<string>();
  const byName = new Map(foods.map((food) => [food.foodName.toLowerCase(), food] as const));
  for (const { foodId, foodName, ediblePart } of sorted) {
    if (ediblePart?.percent === undefined || ediblePart.sourceId === undefined) {
      foodsWithoutValue.push(foodId);
      continue;
    }
    const { percent, sourceId } = ediblePart;
    const withSkin = WITHOUT_SKIN.test(foodName)
      ? byName.get(foodName.toLowerCase().replace(WITHOUT_SKIN, "med skinn"))
      : undefined;
    parts[foodId] = {
      percent,
      sourceId,
      ...(withSkin?.ediblePart?.sourceId !== undefined &&
      isWithSkin(percent, withSkin.ediblePart.percent)
        ? { withSkinFoodId: withSkin.foodId }
        : {}),
    };
    sourceIds.add(ediblePart.sourceId);
  }
  return EdiblePartTable.parse({
    _meta: {
      sourceRecordId: MATVARETABELLEN_SOURCE_RECORD_ID,
      endpoint: MATVARETABELLEN_FOODS_ENDPOINT,
      attribution: `${MATVARETABELLEN_TITLE} (${MATVARETABELLEN_PUBLISHER})`,
      retrievedAt,
      foodsWithoutValue,
      sourceCodes: Object.fromEntries(
        [...sourceIds].sort().map((id) => [id, sourceDescriptions.get(id) ?? ""]),
      ),
    },
    foods: parts,
  });
}

export const ediblePartTable: EdiblePartTable = EdiblePartTable.parse(tableJson);

export interface EdiblePart {
  /** Spiselig andel av hel vare, i (0, 1]. */
  fraction: number;
  sourceId: string;
  sourceDescription: string;
}

/** Spiselig andel for en matvare, eller undefined når kilden ikke har den (aldri antatt 100 %). */
export function ediblePartFor(foodId: string): EdiblePart | undefined {
  const part = ediblePartTable.foods[foodId];
  if (part === undefined) return undefined;
  return {
    fraction: part.percent / 100,
    sourceId: part.sourceId,
    sourceDescription: ediblePartTable._meta.sourceCodes[part.sourceId]!,
  };
}

/**
 * Hvor mye av varen, slik den selges, som er denne matvaren. Er matvaren uten skinn, men med bein, selges den
 * med skinnet på (#886). Beinet veier det samme på begge, så andelen følger av de to prosentene. Hel kylling:
 * 0,66 × (1 − 0,71) ÷ (1 − 0,66) = 56 %. For alle andre matvarer er det den spiselige andelen.
 */
function soldEdibleFraction(foodId: string): number | undefined {
  const food = ediblePartTable.foods[foodId];
  if (food === undefined) return undefined;
  const fraction = food.percent / 100;
  const withSkin = food.withSkinFoodId && ediblePartTable.foods[food.withSkinFoodId];
  if (!withSkin) return fraction;
  return (fraction * (1 - withSkin.percent / 100)) / (1 - fraction);
}

/** {@link soldEdibleFraction} for alle matvarene, til prisberegningen. */
export const soldEdibleFractionByFoodId: ReadonlyMap<string, number> = new Map(
  Object.keys(ediblePartTable.foods).map((foodId) => [foodId, soldEdibleFraction(foodId)!]),
);
