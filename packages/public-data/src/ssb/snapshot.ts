import snapshotJson from "./fixtures/ssb-price-index-snapshot.json";
import { SsbPriceIndexSnapshot } from "./rawSchema";

/**
 * Den validerte, kontrollerte SSB-indeksen per matvaregruppe og måned (kildebelagt, KUN price). Hentet fra
 * SSBs godkjente PxWebApi (tabell 14700) av `scripts/acquire.ts`, som kjøres når SSB publiserer en ny måned.
 */
export const ssbPriceIndexSnapshot: SsbPriceIndexSnapshot =
  SsbPriceIndexSnapshot.parse(snapshotJson);
