import snapshotJson from "./fixtures/matvaretabellen-test-snapshot.json";
import { Snapshot } from "./rawSchema";
import { ACQUIRED_SELECTION, INGREDIENT_SELECTION, mapSnapshotToImport } from "./mapFood";

/**
 * Den validerte test-snapshoten (kontrollert, liten; IKKE en fullimport). Validering mot
 * `Snapshot`-schemaet skjer ved innlasting, akkurat som for annen data i repoet.
 */
export const matvaretabellenTestSnapshot = Snapshot.parse(snapshotJson);

/** Ferdig mappede, validerte domeneobjekter fra test-snapshoten. */
export const matvaretabellenImport = mapSnapshotToImport(matvaretabellenTestSnapshot);

const foodNameById = new Map(
  matvaretabellenTestSnapshot.rows.map(({ raw }) => [raw.foodId, raw.foodName] as const),
);
const foodNames = [...INGREDIENT_SELECTION, ...ACQUIRED_SELECTION].flatMap(
  ({ foodId, ingredientId }) => {
    const name = foodNameById.get(foodId);
    return name === undefined ? [] : [{ ingredientId, name }];
  },
);

/** Hva Matvaretabellen kaller matvaren bak hver korpus-ingrediens («Squash, zucchini, rå» for squash). */
export function corpusFoodNames(): ReadonlyArray<{ ingredientId: string; name: string }> {
  return foodNames;
}
