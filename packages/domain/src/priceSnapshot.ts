import { z } from "zod";
import { PriceItemForm } from "./ediblePrice";

/**
 * Prisobservasjon og versjonerte prissnapshot-rader (ADR 0177, pris).
 *
 * `PriceObservation` er ÉN observert, representativ hverdagspris (kr/kg) for én ingrediens, regnet ut av
 * kode fra verifiserte Kassalapp-produktdata (prinsipp 9). Samme form brukes av det committede
 * prisliste-snapshotet i `@etisk-mat/public-data` (fallback) og av radene i databasen.
 *
 * `IngredientPriceSnapshot` er en uforanderlig DB-rad: observasjonen + hvem som la den inn, hvorfor og
 * når. En ny pris er alltid en NY rad (ny versjon); gjeldende pris er den nyeste rader som ikke er
 * trukket tilbake. En rad kan bare trekkes tilbake (kontroll underkjente), aldri endres eller slettes.
 */
export const PriceObservation = z.object({
  /** Ingrediens-id (korpus-id som `ing-mvt-melk` eller UUID for live-ingredienser). */
  ingredientId: z.string().min(1),
  /** Strekkode (kan være null for løsvekt-/butikk-koder uten ekte EAN). */
  ean: z.string().nullable().optional(),
  /** Det valgte produktets navn. */
  productName: z.string().min(1),
  /** Butikken prisen ble observert i. */
  store: z.string().nullable().optional(),
  /** Pris per kilo i NOK (faktatall) – hovedtallet. */
  nokPerKg: z.number().positive(),
  /** Nedre «typisk» kr/kg (trimmet bånd fra sammenlignbare hverdagsvarer). */
  nokPerKgLow: z.number().positive().optional(),
  /** Øvre «typisk» kr/kg. */
  nokPerKgHigh: z.number().positive().optional(),
  /** Antall sammenlignbare varer båndet bygger på. */
  bandSampleSize: z.number().int().nonnegative().optional(),
  currency: z.literal("NOK"),
  /** Pakkeprisen (NOK) prisen ble regnet fra. */
  sourcePrice: z.number().nullable().optional(),
  /** Pakkestørrelse + enhet. */
  packageWeight: z.number().positive(),
  packageUnit: z.string().min(1),
  /** Hvor pakkestørrelsen kom fra: strukturerte felt, varenavnet, oppgitt avrent vekt, avrent vekt
   *  anslått med en kildebelagt andel etter regel (varer i lake, ADR 0191), avrent vekt regnet fra
   *  andelen produsenten oppgir i ingredienslisten (#870), eller størrelsen andre butikker oppgir for
   *  samme strekkode. */
  weightSource: z.enum([
    "field",
    "name",
    "drained",
    "drained_estimated",
    "drained_share",
    "other_store",
  ]),
  /** Hva kr/kg-omregningen bygde på. */
  basis: z.enum(["weight", "volume", "piece"]),
  /**
   * Om vekten gjelder hel vare eller bare det som spises (issue #645), for hovedvaren og for varene i hver
   * ende av «typisk spenn». Utelatt = ukjent. Kiloprisene over er alltid butikkens, uten korreksjon;
   * `ediblePrice` retter dem når de brukes.
   */
  itemForm: PriceItemForm.optional(),
  lowItemForm: PriceItemForm.optional(),
  highItemForm: PriceItemForm.optional(),
  /** Produkt-URL (kildelenke). */
  url: z.string().nullable().optional(),
  /** Når kilden sist så prisen i butikken (ISO). Mangler når kilden ikke oppgir det. */
  sourcePriceDate: z.string().min(1).nullable().optional(),
  /** Hvor mange butikker prisen er valgt blant. */
  sourceStoreCount: z.number().int().positive().optional(),
  /** Hentetidspunkt (ISO). */
  retrievedAt: z.string().min(1),
});
export type PriceObservation = z.infer<typeof PriceObservation>;

/** Hvordan en prissnapshot-rad kom inn i databasen. */
export const PriceSnapshotOrigin = z.enum(["agent", "import"]);
export type PriceSnapshotOrigin = z.infer<typeof PriceSnapshotOrigin>;

/** Lengste begrunnelse en prisversjon kan lagres med. */
export const PRICE_RATIONALE_MAX = 2000;

/** Lengste søkeord som kan lagres med en pris eller en ingrediens. */
export const SEARCH_TERM_MAX = 100;

/** Det som skrives når en ny prisversjon legges inn (id/tidsstempler settes av databasen). */
export const NewIngredientPriceSnapshot = PriceObservation.extend({
  /** Kilderegister-id; i dag bare Kassalapp. */
  sourceRecordId: z.literal("src-kassalapp"),
  origin: PriceSnapshotOrigin,
  /** Oppslaget som ga raden (f.eks. strekkodene agenten valgte), for sporbarhet og kontroll. */
  lookupKey: z.string().min(1).max(500),
  /** Begrunnelsen for valget (agentens eller importens). */
  rationale: z.string().min(1).max(PRICE_RATIONALE_MAX),
  /** Hvem som la inn raden (agentnøkkelens navn eller importjobben). */
  createdBy: z.string().min(1).max(200),
  /** Søkeordet som førte til varen, så neste oppdatering kan begynne der. */
  searchTerm: z.string().trim().min(1).max(SEARCH_TERM_MAX).optional(),
});
export type NewIngredientPriceSnapshot = z.infer<typeof NewIngredientPriceSnapshot>;

/** En lagret, uforanderlig prisversjon. */
export const IngredientPriceSnapshot = NewIngredientPriceSnapshot.extend({
  id: z.string().uuid(),
  createdAt: z.string().min(1),
  /** Satt når raden er trukket tilbake (f.eks. underkjent i kontroll). Da teller den ikke lenger. */
  retractedAt: z.string().nullable(),
  retractedReason: z.string().nullable(),
});
export type IngredientPriceSnapshot = z.infer<typeof IngredientPriceSnapshot>;

/**
 * Gjeldende pris per ingrediens: den nyeste raden som ikke er trukket tilbake. Ren funksjon; lik
 * `createdAt` avgjøres på id så resultatet er deterministisk.
 */
export function currentPriceSnapshots(
  snapshots: readonly IngredientPriceSnapshot[],
): Map<string, IngredientPriceSnapshot> {
  const current = new Map<string, IngredientPriceSnapshot>();
  for (const snapshot of snapshots) {
    if (snapshot.retractedAt !== null) continue;
    const existing = current.get(snapshot.ingredientId);
    if (!existing || isNewer(snapshot, existing)) current.set(snapshot.ingredientId, snapshot);
  }
  return current;
}

function isNewer(a: IngredientPriceSnapshot, b: IngredientPriceSnapshot): boolean {
  const at = Date.parse(a.createdAt);
  const bt = Date.parse(b.createdAt);
  if (at !== bt) return at > bt;
  return a.id > b.id;
}

/** Gjelder pakningsvekten varen uten væsken den ligger i? */
export function isDrainedWeight(source: PriceObservation["weightSource"]): boolean {
  return source === "drained" || source === "drained_estimated" || source === "drained_share";
}
