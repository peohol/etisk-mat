import { z } from "zod";
import { Confidence, Id } from "./common";

/**
 * Beslutning fra den semantiske dedup-agenten (ADR 0052 steg 7): er kandidaten «samme rett»
 * som en eksisterende oppskrift? Policy (repo-eier): LAV terskel for å forkaste nesten-duplikater
 * – heller færre, unike oppskrifter enn mange nesten like. Terskelen håndheves i prompten;
 * dette skjemaet er datakontrakten.
 */
export const RecipeDedupDecision = z
  .object({
    /** unique = behold; duplicate = forkast (lav terskel); needs_review = genuint usikker. */
    decision: z.enum(["unique", "duplicate", "needs_review"]),
    /** Hvilken eksisterende oppskrift kandidaten er duplikat av. Påkrevd ved `duplicate`. */
    duplicateOfRecipeId: Id.optional(),
    /** Kort begrunnelse på norsk bokmål (navnelikhet, ingrediensoverlapp, format). */
    reasoning: z.string().min(1),
    confidence: Confidence,
  })
  .superRefine((decision, ctx) => {
    if (decision.decision === "duplicate" && decision.duplicateOfRecipeId === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["duplicateOfRecipeId"],
        message: "duplicateOfRecipeId er påkrevd når decision er duplicate.",
      });
    }
    if (decision.decision === "unique" && decision.duplicateOfRecipeId !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["duplicateOfRecipeId"],
        message: "duplicateOfRecipeId skal ikke settes når decision er unique.",
      });
    }
  });
export type RecipeDedupDecision = z.infer<typeof RecipeDedupDecision>;
