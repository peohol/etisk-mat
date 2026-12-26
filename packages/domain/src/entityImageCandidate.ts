import { z } from "zod";
import { Id, IsoDateTime } from "./common";
import { EntityImageType } from "./entityImage";

/**
 * Et bildeforslag fra ChatGPT som venter på, eller har fått, repo-eiers avgjørelse (#812). Fila ligger i den
 * private bucketen `image-candidates`. Når forslaget godkjennes, kopieres fila til `entity-images`, og bildet
 * får `source: ai_generated` med forslagets id som `provenanceRunId`. Avgjorte forslag beholdes som spor.
 */

export const EntityImageCandidateStatus = z.enum(["pending", "approved", "rejected"]);
export type EntityImageCandidateStatus = z.infer<typeof EntityImageCandidateStatus>;

/** Alternativteksten leses opp for blinde og svaksynte, og er påkrevd for bilder som sendes inn. */
export const IMAGE_ALT_TEXT_MAX = 200;
export const ImageAltText = z.string().trim().min(5).max(IMAGE_ALT_TEXT_MAX);

/** Merknaden når et forslag avslås. ChatGPT får den som hjelp til neste forsøk. */
export const IMAGE_DECISION_NOTE_MAX = 500;

export const NewEntityImageCandidate = z.object({
  entityType: EntityImageType,
  entityId: Id,
  storagePath: z.string().min(1),
  altText: ImageAltText,
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** SHA-256 (hex) av fila slik den kom, før beskjæring og komprimering. */
  sourceSha256: z.string().regex(/^[0-9a-f]{64}$/),
  /** Versjonen av stilreglene (`PROMPT_VERSIONS.imageGeneration`) da bildet ble sendt inn. */
  promptVersion: z.string().min(1),
});
export type NewEntityImageCandidate = z.infer<typeof NewEntityImageCandidate>;

export const EntityImageCandidate = NewEntityImageCandidate.extend({
  id: z.string().uuid(),
  altText: z.string().min(1),
  status: EntityImageCandidateStatus,
  submittedAt: IsoDateTime,
  decidedAt: IsoDateTime.nullable(),
  decisionNote: z.string().nullable(),
});
export type EntityImageCandidate = z.infer<typeof EntityImageCandidate>;
