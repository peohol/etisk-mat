import { z } from "zod";
import { IsoDateTime, MAX_PRICE_AGE_YEARS } from "@etisk-mat/domain";

/**
 * Zod-schema for den kontrollerte SSB-snapshoten vi lagrer (PxWebApi, tabell 14700: «Konsumprisindeks,
 * etter vare- og tjenestegruppe»). SSB er menneskelig godkjent KUN for `price` (kilde-id `src-ssb`,
 * NLOD/CC BY 4.0). Snapshoten gir prisUTVIKLING per matvaregruppe og måned, ikke butikkpriser. Den brukes
 * til å justere gamle butikkpriser for prisstigning. Bare gruppene ingrediensene er koblet til
 * (`ingredientGroups.ts`) hentes; det er IKKE en fullimport.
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

/** Statistikkvariabelen vi henter: indeksnivået (referanseår = 100). */
export const SSB_INDEX_CONTENT_CODE = "KpiIndMnd";
/** Så mange måneder hentes: alderen en pris kan ha, og litt til fordi indeksen kommer måneden etter. */
export const SSB_INDEX_MONTHS = MAX_PRICE_AGE_YEARS * 12 + 4;

/** En måned slik SSB skriver den, f.eks. «2026M08». Sorterer riktig som tekst. */
export const SsbMonth = z
  .string()
  .regex(/^\d{4}M\d{2}$/, "måneden må være på formen ÅÅÅÅMmm, f.eks. 2026M05.");

/** Indeksen for én varegruppe, én verdi per måned i snapshotets `months`. */
export const SsbPriceIndexRow = z.object({
  /** COICOP-kode, f.eks. "01.1.2". */
  groupCode: z.string().min(1),
  /** SSBs egen etikett, gjengitt uendret. */
  groupLabel: z.string().min(1),
  /** `null` når SSB ikke har tall for måneden (mange undergrupper starter i 2026). */
  index: z.array(z.number().positive().nullable()),
});
export type SsbPriceIndexRow = z.infer<typeof SsbPriceIndexRow>;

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

export const SsbPriceIndexSnapshotMeta = z.object({
  description: z.string().min(1),
  sourceRecordId: z.literal(SSB_SOURCE_RECORD_ID),
  publisher: z.literal(SSB_PUBLISHER),
  endpoint: z.string().url(),
  tableId: z.string().min(1),
  tableTitle: z.string().min(1),
  /** Lesbar etikett for indeksens referanseår, f.eks. "Konsumprisindeks (2025=100)". */
  indexBaseLabel: z.string().min(1),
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
export type SsbPriceIndexSnapshotMeta = z.infer<typeof SsbPriceIndexSnapshotMeta>;

export const SsbPriceIndexSnapshot = z
  .object({
    _meta: SsbPriceIndexSnapshotMeta,
    /** Månedene radene har verdier for, eldste først. */
    months: z.array(SsbMonth).min(2),
    rows: z.array(SsbPriceIndexRow).min(1),
  })
  .superRefine(({ months, rows }, ctx) => {
    if (months.some((month, i) => i > 0 && month <= months[i - 1]!)) {
      ctx.addIssue({ code: "custom", path: ["months"], message: "Månedene må stå i rekkefølge." });
    }
    rows.forEach((row, i) => {
      if (row.index.length !== months.length) {
        ctx.addIssue({
          code: "custom",
          path: ["rows", i, "index"],
          message: `Varegruppe ${row.groupCode} har ${row.index.length} verdier for ${months.length} måneder.`,
        });
      }
    });
  });
export type SsbPriceIndexSnapshot = z.infer<typeof SsbPriceIndexSnapshot>;
