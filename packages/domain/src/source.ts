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
  license: z.string().min(1).optional(),
  notes: z.string().optional(),
});
export type SourceMetadata = z.infer<typeof SourceMetadata>;
