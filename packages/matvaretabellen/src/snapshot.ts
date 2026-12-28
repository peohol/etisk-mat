import type { ServingPortion } from "@etisk-mat/domain";
import snapshotJson from "./fixtures/matvaretabellen-test-snapshot.json";
import { Snapshot } from "./rawSchema";
import {
  ACQUIRED_SELECTION,
  INGREDIENT_SELECTION,
  mapSnapshotToImport,
  servingPortionOf,
} from "./mapFood";

/**
 * Den validerte test-snapshoten (kontrollert, liten; IKKE en fullimport). Validering mot
 * `Snapshot`-schemaet skjer ved innlasting, akkurat som for annen data i repoet.
 */
export const matvaretabellenTestSnapshot = Snapshot.parse(snapshotJson);

/** Ferdig mappede, validerte domeneobjekter fra test-snapshoten. */
export const matvaretabellenImport = mapSnapshotToImport(matvaretabellenTestSnapshot);

const rowById = new Map(matvaretabellenTestSnapshot.rows.map((row) => [row.raw.foodId, row]));
/** Raden bak hver korpus-ingrediens. */
const corpusRows = [...INGREDIENT_SELECTION, ...ACQUIRED_SELECTION].flatMap(
  ({ foodId, ingredientId }) => {
    const row = rowById.get(foodId);
    return row === undefined ? [] : [{ ingredientId, row }];
  },
);
const foodNames = corpusRows.map(({ ingredientId, row }) => ({
  ingredientId,
  name: row.raw.foodName,
}));

/** Matvarens eget mål «porsjon» for korpus-ingrediensene som har det. */
export const corpusServingPortions: ReadonlyMap<string, ServingPortion> = new Map(
  corpusRows.flatMap(({ ingredientId, row }) => {
    const portion = servingPortionOf(row);
    return portion ? [[ingredientId, portion] as const] : [];
  }),
);

/** Hva Matvaretabellen kaller matvaren bak hver korpus-ingrediens («Squash, zucchini, rå» for squash). */
export function corpusFoodNames(): ReadonlyArray<{ ingredientId: string; name: string }> {
  return foodNames;
}
