import snapshotJson from "./fixtures/ssb-kpi-food-snapshot.json";
import { SsbPriceSnapshot } from "./rawSchema";

/**
 * Den validerte, kontrollerte SSB-pris-snapshoten (kildebelagt, KUN price). Validering mot
 * `SsbPriceSnapshot`-schemaet skjer ved innlasting, akkurat som for annen data i repoet. Hentet
 * LIVE fra SSBs godkjente PxWebApi (tabell 14700) av `scripts/acquire.ts`.
 */
export const ssbPriceSnapshot = SsbPriceSnapshot.parse(snapshotJson);
