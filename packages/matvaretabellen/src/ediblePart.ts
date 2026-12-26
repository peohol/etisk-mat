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
      z.object({ percent: z.number().positive().max(100), sourceId: z.string().min(1) }),
    ),
  })
  .superRefine((table, ctx) => {
    for (const [foodId, { sourceId }] of Object.entries(table.foods)) {
      if (table._meta.sourceCodes[sourceId] === undefined) {
        ctx.addIssue({
          code: "custom",
          message: `Kildekoden «${sourceId}» (matvare ${foodId}) mangler beskrivelse.`,
        });
      }
    }
  });
export type EdiblePartTable = z.infer<typeof EdiblePartTable>;

/** Bygger tabellen fra API-svaret. Kaster når en kildekode mangler beskrivelse. */
export function buildEdiblePartTable(
  foods: readonly Pick<ApiFood, "foodId" | "ediblePart">[],
  sourceDescriptions: ReadonlyMap<string, string>,
  retrievedAt: string,
): EdiblePartTable {
  const sorted = [...foods].sort((a, b) => a.foodId.localeCompare(b.foodId, "en"));
  const parts: EdiblePartTable["foods"] = {};
  const foodsWithoutValue: string[] = [];
  const sourceIds = new Set<string>();
  for (const { foodId, ediblePart } of sorted) {
    if (ediblePart?.percent === undefined || ediblePart.sourceId === undefined) {
      foodsWithoutValue.push(foodId);
      continue;
    }
    parts[foodId] = { percent: ediblePart.percent, sourceId: ediblePart.sourceId };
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
