import { z } from "zod";
import { IsoDateTime } from "@etisk-mat/domain";
import type { ApiFood } from "./api";
import type { RawMeasuredValue } from "./rawSchema";
import { computeSnapshotHash } from "./snapshotHash";
import {
  MATVARETABELLEN_FOODS_ENDPOINT,
  MATVARETABELLEN_PUBLISHER,
  MATVARETABELLEN_SOURCE_RECORD_ID,
  MATVARETABELLEN_TITLE,
} from "./sourceInfo";
import tableJson from "./fixtures/matvaretabellen-vitamin-a-re.json";

/**
 * Vitamin A i RE for matvarene i Matvaretabellen (#846). Anbefalt inntak er oppgitt i RE, men radene som ble hentet
 * før 1.1.2027, har bare RAE. De radene endres aldri, så RE-tallet leses herfra. Nye rader får RE med én gang.
 *
 * RE kan ikke regnes ut fra RAE: 6 µg betakaroten er 1 RE, men det trengs 12 µg til 1 RAE. Tabellen lages av
 * `pnpm --filter @etisk-mat/matvaretabellen acquire-vitamin-a` og redigeres aldri for hånd.
 */
export const VITAMIN_A_RE_ID = "Vit A RE";
export const VITAMIN_A_RE_UNIT = "RE";

const VitaminATable = z.object({
  _meta: z.object({
    sourceRecordId: z.literal(MATVARETABELLEN_SOURCE_RECORD_ID),
    endpoint: z.literal(MATVARETABELLEN_FOODS_ENDPOINT),
    attribution: z.string().min(1),
    retrievedAt: IsoDateTime,
  }),
  /** Matvarekoden → µg RE per 100 g og Matvaretabellens kildekode. Matvarer uten tall er ikke med. */
  foods: z.record(z.string().min(1), z.tuple([z.number().nonnegative(), z.string().min(1)])),
});
export type VitaminATable = z.infer<typeof VitaminATable>;

/** Bygger tabellen fra API-svaret. Kaster når tallet står i en annen enhet enn RE. */
export function buildVitaminATable(
  foods: readonly Pick<ApiFood, "foodId" | "constituents">[],
  retrievedAt: string,
): VitaminATable {
  const rows = foods.flatMap(({ foodId, constituents }) => {
    const found = constituents.find((item) => item.nutrientId === VITAMIN_A_RE_ID);
    if (found?.quantity === undefined || found.sourceId === undefined) return [];
    if (found.unit !== VITAMIN_A_RE_UNIT) {
      throw new Error(`Uventet enhet for vitamin A i matvare ${foodId}: «${found.unit}».`);
    }
    return [[foodId, [found.quantity, found.sourceId]] as const];
  });
  return VitaminATable.parse({
    _meta: {
      sourceRecordId: MATVARETABELLEN_SOURCE_RECORD_ID,
      endpoint: MATVARETABELLEN_FOODS_ENDPOINT,
      attribution: `${MATVARETABELLEN_TITLE} (${MATVARETABELLEN_PUBLISHER})`,
      retrievedAt,
    },
    foods: Object.fromEntries(rows.sort(([a], [b]) => (a < b ? -1 : 1))),
  });
}

const table = VitaminATable.parse(tableJson);

/** Hentingen tallene kommer fra. Bevisene peker på den, fordi radens fingeravtrykk ikke omfatter dem. */
export const vitaminASnapshot = {
  retrievedAt: table._meta.retrievedAt,
  snapshotHash: computeSnapshotHash(table.foods),
};

/** Vitamin A i RE for en matvare, eller `undefined` når Matvaretabellen ikke oppgir det. Aldri 0 for ukjent. */
export function vitaminAReOf(foodId: string): RawMeasuredValue | undefined {
  const found = table.foods[foodId];
  return found && { quantity: found[0], sourceId: found[1], unit: VITAMIN_A_RE_UNIT };
}
