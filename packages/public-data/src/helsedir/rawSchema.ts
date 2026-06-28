import { z } from "zod";
import { IsoDateTime } from "@etisk-mat/domain";
import { HELSEDIR_INNHOLD_BASE } from "./api";

/**
 * Zod-schema for den kontrollerte Helsedirektoratet-metodikk-snapshoten vi lagrer (Innholdstjeneste-
 * API-et, `api.helsedirektoratet.no/innhold`). Helsedirektoratet er menneskelig godkjent KUN for
 * `scoring_methodology` (kilde-id `src-helsedir-kostrad`, NLOD). Snapshoten er en KURATERT MANIFEST
 * av de normative kostråd-/ernæringsdokumentene som utgjør det metodiske grunnlaget for helseskåren –
 * IKKE per-ingrediens-tall (det er Matvaretabellens rolle).
 *
 * Dette er IKKE en fullimport: vi henter et lite, kuratert utvalg dokumenter (se `curated.ts`).
 * Hvert dokuments metadata gjengis UENDRET fra Helsedirektoratet (NLOD-krav: ikke endre det faglige
 * innholdet). Selve mappingen «normativt innhold → vekting i en helse-skåringsformel» er bevisst IKKE
 * gjort her – det krever en egen, versjonert modellbeslutning (ADR 0077).
 *
 * MERK: De eksakte nettsidene «Kostråd og næringsstoffer» (faglige råd) og «Referanseverdier for
 * energi og næringsstoffer» finnes ikke som diskrete ressurser i Innholdstjeneste-API-et; API-et
 * eksponerer de underliggende retningslinjene/veilederne/rapportene (kunnskaps-/metodikkgrunnlaget).
 * Referanseverdiene (NNR 2023) ligger transkribert i `packages/scoring/src/referenceIntake.ts`
 * (ADR 0102) og hentes ikke herfra.
 */

export const HELSEDIR_SOURCE_RECORD_ID = "src-helsedir-kostrad";
export const HELSEDIR_PUBLISHER = "Helsedirektoratet";
export const HELSEDIR_ATTRIBUTION = "Helsedirektoratet";
export const HELSEDIR_LICENSE =
  "NLOD (Norsk lisens for offentlige data) – fri bruk, også kommersielt, med kildeangivelse. Krav: " +
  "oppgi Helsedirektoratet som kilde, ikke fremstå som/på vegne av dem, ikke endre det faglige " +
  "innholdet, hold deg innenfor loven.";

/** Produksjonsbasen for Innholdstjeneste-API-et (gjenbruker `HELSEDIR_INNHOLD_BASE` fra api.ts). */
export const HELSEDIR_INNHOLD_ENDPOINT = HELSEDIR_INNHOLD_BASE;

/** Innholdstypene (API-listene) vi henter kuraterte dokumenter fra. */
export const HELSEDIR_CONTENT_TYPES = ["retningslinjer", "veiledere", "rapporter"] as const;
export type HelsedirContentType = (typeof HELSEDIR_CONTENT_TYPES)[number];

/**
 * Ett kuratert normativt dokument, med metadata gjengitt UENDRET fra Helsedirektoratets
 * Innholdstjeneste. Kildedatoene lagres som rå strenger slik kilden oppgir dem (f.eks.
 * "2026-04-09T08:48", uten sekunder/tidssone) – de gjengis uendret, ikke normaliseres.
 */
export const HelsedirDocument = z.object({
  /** Helsedirektoratets stabile dokument-id, f.eks. "0006-0032-3e14d5c5-…". */
  id: z.string().min(1),
  /** API-innholdstypen dokumentet ble hentet fra. */
  contentType: z.enum(HELSEDIR_CONTENT_TYPES),
  /** Helsedirektoratets egen tittel, gjengitt uendret. */
  title: z.string().min(1),
  /** Helsedirektoratets `dokumentType`, f.eks. "Infobit". */
  documentType: z.string().min(1),
  /** Eier/utgiver slik kilden oppgir den (eier-array sammenslått, ev. "Helsedirektoratet"). */
  owner: z.string().min(1),
  /** Redaksjonell status, f.eks. "Gjeldende". */
  status: z.string().min(1),
  /** Språk-kode, f.eks. "no". */
  language: z.string().min(1),
  /** Kanonisk nettside-URL for dokumentet hos Helsedirektoratet. */
  url: z.string().url(),
  /** `forstPublisert` – rå streng fra kilden (kan mangle). */
  firstPublished: z.string().nullable(),
  /** `sistFagligOppdatert` – rå streng fra kilden (kan mangle). */
  lastProfessionallyUpdated: z.string().nullable(),
  /** `sistOppdatert` – rå streng fra kilden (kan mangle). */
  lastUpdated: z.string().nullable(),
  /** `tema` – Helsedirektoratets egne tema-etiketter, uendret. */
  themes: z.array(z.string()),
});
export type HelsedirDocument = z.infer<typeof HelsedirDocument>;

export const HelsedirMethodologySnapshotMeta = z.object({
  description: z.string().min(1),
  sourceRecordId: z.literal(HELSEDIR_SOURCE_RECORD_ID),
  publisher: z.literal(HELSEDIR_PUBLISHER),
  endpoint: z.string().url(),
  license: z.string().min(1),
  attribution: z.literal(HELSEDIR_ATTRIBUTION),
  /** Når VI hentet dataen. */
  retrievedAt: IsoDateTime,
  snapshotHashAlgorithm: z.string().min(1),
  snapshotHash: z
    .string()
    .regex(/^sha256:[0-9a-f]{64}$/, "snapshotHash må være 'sha256:<64 hex-tegn>'."),
  /** Eksplisitt invariant: kontrollert, kuratert utvalg – ikke en fullimport. */
  isFullImport: z.literal(false),
  note: z.string().min(1),
});
export type HelsedirMethodologySnapshotMeta = z.infer<typeof HelsedirMethodologySnapshotMeta>;

export const HelsedirMethodologySnapshot = z.object({
  _meta: HelsedirMethodologySnapshotMeta,
  documents: z.array(HelsedirDocument).min(1).max(50),
});
export type HelsedirMethodologySnapshot = z.infer<typeof HelsedirMethodologySnapshot>;
