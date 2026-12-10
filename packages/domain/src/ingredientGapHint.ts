import { z } from "zod";
import { Id, IsoDateTime, isHttpUrl } from "./common";

/**
 * «Fyll hull»-flyten (Fase 5, omdefinert 2026-07-01).
 *
 * Systemet KJENNER hvilke dimensjoner (næring/miljø/dyrevelferd/pris) som mangler data for en
 * ingrediens DETERMINISTISK (se `ingredient-gaps`-laget i web), så det finnes ingen «meld inn at noe
 * mangler». Det admin gjør, er å knytte en KOMMENTAR og/eller KILDE-LENKE til et bestemt hull og sende
 * det til agent-innboksen for agentisk gjennomgang. Denne modellen er den persistable «hint»-en.
 *
 * Et hull regnes som håndtert AUTOMATISK når dataen faktisk finnes (da forsvinner hullet av seg selv);
 * `dismissed` lar admin i tillegg skjule et hull som ikke er relevant / ikke vil bli fylt.
 *
 * VIKTIG: dette er ikke en kildebelagt faktapåstand – det er en INSTRUKS/pekepinn til agenten. Selve
 * dataen (med kilde) fylles deterministisk senere (agent/enter_data), aldri her.
 */

/** Dimensjonene et hull kan gjelde (samme vokabular som detektorenes `missing_*`). */
export const IngredientGapDimension = z.enum(["environment", "welfare", "price", "nutrition"]);
export type IngredientGapDimension = z.infer<typeof IngredientGapDimension>;

/**
 * Dimensjonene der admin-«Godkjenn» er avviklet etter verifisert pilot (ADR 0177, trinn A): hull fylles
 * av agentkøen med uavhengig kontroll. Et redaktørhint (kommentar) blir stående som bestilling for
 * agentene og behandles ikke lenger av Routinens «fyll hull»-løype. Bevisst egen liste, ikke de
 * agentfyllbare dimensjonene: en ny dimensjon beholder admin-godkjenningen til dens pilot er verifisert.
 */
export const ADMIN_APPROVAL_RETIRED_DIMENSIONS: readonly IngredientGapDimension[] = [
  "environment",
  "welfare",
  "nutrition",
  "price",
];

/** Om hull i dimensjonen fylles av agentkøen (ikke av Routinen eller admin-godkjenning). */
export function isAgentQueueGapDimension(dimension: string): boolean {
  return (ADMIN_APPROVAL_RETIRED_DIMENSIONS as readonly string[]).includes(dimension);
}

/** Livssyklus for en hint: sendt til agent (venter) eller skjult som ikke relevant. */
export const IngredientGapHintStatus = z.enum(["submitted", "dismissed"]);
export type IngredientGapHintStatus = z.infer<typeof IngredientGapHintStatus>;

/**
 * En admin-hint knyttet til ÉT hull (ingrediens + dimensjon). Minst én av `comment`/`sourceUrl` kreves
 * når den er `submitted` (en tom hint gir agenten ingenting); `dismissed` kan stå uten.
 */
export const IngredientGapHint = z
  .object({
    ingredientId: Id,
    dimension: IngredientGapDimension,
    /** Fritekst-instruks/pekepinn til agenten (norsk bokmål). */
    comment: z.string().min(1).optional(),
    /** Mulig kilde admin har funnet. http(s), håndheves. Agenten verifiserer selv. */
    sourceUrl: z.string().refine(isHttpUrl, "sourceUrl må være en http(s)-URL.").optional(),
    status: IngredientGapHintStatus.default("submitted"),
    /** Innlogget aktør (e-post), når kjent. Settes server-side fra økten, aldri fra klienten. */
    submittedBy: z.string().min(1).optional(),
  })
  .superRefine((hint, ctx) => {
    if (hint.status === "submitted" && hint.comment === undefined && hint.sourceUrl === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["comment"],
        message: "En hint til agenten må ha en kommentar og/eller en kilde-lenke.",
      });
    }
  });
export type IngredientGapHint = z.infer<typeof IngredientGapHint>;

/** En LAGRET hint slik admin-lista leser den: hint-innhold + row-metadata (tidsstempler fra DB). */
export const StoredIngredientGapHint = z
  .object({
    ingredientId: Id,
    dimension: IngredientGapDimension,
    comment: z.string().min(1).optional(),
    sourceUrl: z.string().refine(isHttpUrl, "sourceUrl må være en http(s)-URL.").optional(),
    status: IngredientGapHintStatus,
    submittedBy: z.string().min(1).optional(),
    createdAt: IsoDateTime,
    updatedAt: IsoDateTime,
  })
  .superRefine((hint, ctx) => {
    if (hint.status === "submitted" && hint.comment === undefined && hint.sourceUrl === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["comment"],
        message: "En hint til agenten må ha en kommentar og/eller en kilde-lenke.",
      });
    }
  });
export type StoredIngredientGapHint = z.infer<typeof StoredIngredientGapHint>;
