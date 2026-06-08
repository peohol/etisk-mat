import snapshotJson from "./fixtures/matvaretabellen-test-snapshot.json";
import { Snapshot } from "./rawSchema";
import { mapSnapshotToImport } from "./mapFood";

/**
 * Den validerte test-snapshoten (kontrollert, liten; IKKE en fullimport). Validering mot
 * `Snapshot`-schemaet skjer ved innlasting, akkurat som for annen data i repoet.
 */
export const matvaretabellenTestSnapshot = Snapshot.parse(snapshotJson);

/** Ferdig mappede, validerte domeneobjekter fra test-snapshoten. */
export const matvaretabellenImport = mapSnapshotToImport(matvaretabellenTestSnapshot);
