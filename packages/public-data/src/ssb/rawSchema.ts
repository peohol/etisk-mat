import { z } from "zod";
import { IsoDateTime } from "@etisk-mat/domain";

/**
 * Zod-schema for den kontrollerte SSB-pris-snapshoten vi lagrer (PxWebApi, tabell 14700:
 * «Konsumprisindeks, etter vare- og tjenestegruppe»). SSB er menneskelig godkjent KUN for `price`
 * (kilde-id `src-ssb`, NLOD/CC BY 4.0). Snapshoten gir PRISNIVÅ/-UTVIKLING per matvaregruppe –
 * IKKE presise butikkpriser per ingrediens. Strukturerte fakta, gjengitt uendret, med attribusjon.
 *
 * Dette er IKKE en fullimport: vi henter et kuratert utvalg varegrupper (matvarer + ni undergrupper)
 * for siste måned. Mapping til pris-skår er et senere steg (krever en ratifisert pris-formel).
 */

export const SSB_SOURCE_RECORD_ID = "src-ssb";
export const SSB_PUBLISHER = "Statistisk sentralbyrå";
export const SSB_ATTRIBUTION = "Statistisk sentralbyrå (SSB)";
export const SSB_LICENSE =
  "NLOD/CC BY 4.0 – fri bruk, også kommersielt, med kildeangivelse (oppgi SSB som kilde).";

/** PxWebApi v0, norsk. Tabell 14700 erstattet den avsluttede 03013 fra 10.02.2026. */
export const SSB_KPI_TABLE_ID = "14700";
export const SSB_KPI_TABLE_ENDPOINT = `https://data.ssb.no/api/v0/no/table/${SSB_KPI_TABLE_ID}/`;
/** Varegruppe-dimensjonen i tabell 14700. */
export const SSB_GROUP_DIMENSION = "VareTjenesteGrp";

/**
 * Statistikkvariablene vi henter, og hvilket lesbart feltnavn de får i snapshoten. Konsumprisindeksen
 * er nivået (referanseår = 100); 12-måneders endring er prisutviklingen; vekten viser hvor stor del av
 * forbruket gruppen utgjør (promille av totalen).
 */
export const SSB_CONTENT_CODES = {
  index: "KpiIndMnd",
  monthlyChangePct: "Manedsendring",
  yearlyChangePct: "Tolvmanedersendring",
  weightPerMille: "KpiVektMnd",
} as const;
export type SsbContentField = keyof typeof SSB_CONTENT_CODES;

/**
 * Varegruppene vi henter: totalindeks (kontekst), matvarer+alkoholfrie (01), matvarer (01.1) og de ni
 * matvare-undergruppene (01.1.1–01.1.9). Dette er COICOP/ECOICOP-koder.
 */
export const SSB_FOOD_GROUP_CODES = [
  "00", // I alt (totalindeks – for kontekst, ikke en matvaregruppe)
  "01", // Matvarer og alkoholfrie drikkevarer
  "01.1", // Matvarer
  "01.1.1", // Brød og kornprodukter
  "01.1.2", // Kjøtt
  "01.1.3", // Fisk og annen sjømat
  "01.1.4", // Melk, ost, egg og andre meieriprodukter
  "01.1.5", // Oljer og fett
  "01.1.6", // Frukt og nøtter
  "01.1.7", // Grønnsaker og belgfrukter
  "01.1.8", // Sukker, syltetøy, honning, sjokolade og sukkervarer
  "01.1.9", // Ferdigretter, krydder og andre matvarer
] as const;

/** Én varegruppe-rad: pris-nivå + utvikling + forbruksvekt for den valgte måneden. */
export const SsbPriceRow = z.object({
  /** COICOP/ECOICOP-kode, f.eks. "01.1.2". */
  groupCode: z.string().min(1),
  /** SSBs egen etikett, gjengitt uendret. */
  groupLabel: z.string().min(1),
  /** Konsumprisindeks (referanseår = 100). Pris-NIVÅET. */
  index: z.number(),
  /** Månedsendring i prosent (kan mangle). */
  monthlyChangePct: z.number().nullable(),
  /** 12-måneders endring i prosent. Pris-UTVIKLINGEN (referanseår-uavhengig). */
  yearlyChangePct: z.number().nullable(),
  /** KPI-vekt i promille av totalt forbruk (viser gruppens andel). */
  weightPerMille: z.number().nullable(),
});
export type SsbPriceRow = z.infer<typeof SsbPriceRow>;

/** Den eksakte PxWebApi-spørringen, lagret for reproduserbarhet/provenans. */
export const PxQuery = z.object({
  query: z.array(
    z.object({
      code: z.string().min(1),
      selection: z.object({ filter: z.string().min(1), values: z.array(z.string()) }),
    }),
  ),
  response: z.object({ format: z.string().min(1) }),
});
export type PxQuery = z.infer<typeof PxQuery>;

export const SsbPriceSnapshotMeta = z.object({
  description: z.string().min(1),
  sourceRecordId: z.literal(SSB_SOURCE_RECORD_ID),
  publisher: z.literal(SSB_PUBLISHER),
  endpoint: z.string().url(),
  tableId: z.string().min(1),
  tableTitle: z.string().min(1),
  /** Lesbar etikett for indeksens referanseår, f.eks. "Konsumprisindeks (2025=100)". */
  indexBaseLabel: z.string().min(1),
  /** Måneden tallene gjelder, f.eks. "2026M05". */
  period: z.string().regex(/^\d{4}M\d{2}$/, "period må være på formen ÅÅÅÅMmm, f.eks. 2026M05."),
  license: z.string().min(1),
  attribution: z.literal(SSB_ATTRIBUTION),
  /** Når VI hentet dataen. */
  retrievedAt: IsoDateTime,
  /** Når SSB sist oppdaterte tabellen (datasettets `updated`). */
  sourceUpdated: IsoDateTime,
  /** Den eksakte spørringen, for reproduserbarhet. */
  query: PxQuery,
  snapshotHashAlgorithm: z.string().min(1),
  snapshotHash: z
    .string()
    .regex(/^sha256:[0-9a-f]{64}$/, "snapshotHash må være 'sha256:<64 hex-tegn>'."),
  /** Eksplisitt invariant: kontrollert utvalg, ikke en fullimport. */
  isFullImport: z.literal(false),
  note: z.string().min(1),
});
export type SsbPriceSnapshotMeta = z.infer<typeof SsbPriceSnapshotMeta>;

export const SsbPriceSnapshot = z.object({
  _meta: SsbPriceSnapshotMeta,
  rows: z.array(SsbPriceRow).min(1).max(50),
});
export type SsbPriceSnapshot = z.infer<typeof SsbPriceSnapshot>;
