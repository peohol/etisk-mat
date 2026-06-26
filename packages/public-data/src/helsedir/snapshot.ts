import snapshotJson from "./fixtures/helsedir-methodology-snapshot.json";
import { HelsedirMethodologySnapshot } from "./rawSchema";

/**
 * Den validerte, kontrollerte Helsedirektoratet-metodikk-snapshoten (kildebelagt, KUN
 * scoring_methodology). Validering mot `HelsedirMethodologySnapshot`-schemaet skjer ved innlasting,
 * akkurat som for annen data i repoet. Hentet LIVE fra Helsedirektoratets godkjente Innholdstjeneste-
 * API (nøkkel-gated) av `scripts/acquire.ts`.
 */
export const helsedirMethodologySnapshot = HelsedirMethodologySnapshot.parse(snapshotJson);
