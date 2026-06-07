import { z } from "zod";
import { Id, IsoDate, IsoDateTime } from "./common";

/** Type kilde en opplysning stammer fra. */
export const SourceType = z.enum([
  "scientific_publication",
  "database",
  "official_guideline",
  "manufacturer",
  "manual_entry",
  "other",
]);
export type SourceType = z.infer<typeof SourceType>;

/** Vurdert pålitelighet for kilden. Inngår i confidence. */
export const SourceReliabilityTier = z.enum(["high", "medium", "low", "unknown"]);
export type SourceReliabilityTier = z.infer<typeof SourceReliabilityTier>;

/** Hvordan opplysningen ble hentet. */
export const RetrievalMethod = z.enum(["manual", "api", "file_import", "other"]);
export type RetrievalMethod = z.infer<typeof RetrievalMethod>;

/**
 * Provenance for en oppskrift, ingrediens eller vurdering.
 * Ikke-forhandlelig: ingenting publiseres uten en SourceMetadata.
 */
export const SourceMetadata = z.object({
  id: Id,
  sourceType: SourceType,
  title: z.string().min(1),
  url: z.string().url().optional(),
  publisher: z.string().min(1).optional(),
  authors: z.array(z.string().min(1)).optional(),
  publishedAt: IsoDate.optional(),
  retrievedAt: IsoDateTime,
  /** Hvordan opplysningen ble hentet. Standard manuell. */
  retrievalMethod: RetrievalMethod.default("manual"),
  /** Vurdert pålitelighet. Standard ukjent til den er vurdert. */
  reliabilityTier: SourceReliabilityTier.default("unknown"),
  /** Versjon/utgave av kilden (f.eks. databaseversjon eller publikasjonsutgave). */
  sourceVersion: z.string().min(1).optional(),
  /** Checksum/hash av hentet innhold, for reproduserbarhet. */
  snapshotHash: z.string().min(1).optional(),
  license: z.string().min(1).optional(),
  notes: z.string().optional(),
});
export type SourceMetadata = z.infer<typeof SourceMetadata>;
