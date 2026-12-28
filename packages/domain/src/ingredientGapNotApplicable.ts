import { z } from "zod";
import { Id, IsoDateTime } from "./common";
import { IngredientGapDimension } from "./ingredientGap";

/**
 * «Ikke aktuelt» for et datahull (ADR 0178). Et hull kan stå åpent der bidraget er null eller
 * ubetydelig i alle oppskrifter (vann har ingen dyrevelferd, salt brukes i spormengder). Da merker en
 * agent hullet som «ikke aktuelt» med en begrunnelse, og en uavhengig kontrollør godkjenner eller
 * forkaster merkingen. En godkjent merking lukker hullet i arbeidslista og teller som dekket med
 * bidrag 0 i summene for energi, næring, klima og pris (ADR 20261214-0rc7, #884). Den endrer ALDRI skårene.
 * Næring for sauser og smakstilsetninger teller bare slik i smaksmengder (#890).
 * At data mangler eller ikke finnes i kildene, er derfor ikke grunn nok: manglende er aldri 0.
 */

/** Hvorfor hullet ikke er aktuelt. Lukket liste, så kontrolløren vet hva som påstås. */
export const GapNotApplicableReason = z.enum([
  /** Dimensjonen gjelder ikke for ingrediensen (f.eks. dyrevelferd eller pris for vann fra springen). */
  "not_relevant",
  /** Ingrediensen brukes bare i så små mengder at dataen ikke påvirker noen oppskrift merkbart. */
  "negligible",
]);
export type GapNotApplicableReason = z.infer<typeof GapNotApplicableReason>;

/** Venter på uavhengig kontroll, eller godkjent. En forkastet merking slettes (sporet ligger i køen). */
export const GapNotApplicableStatus = z.enum(["awaiting_review", "approved"]);
export type GapNotApplicableStatus = z.infer<typeof GapNotApplicableStatus>;

export const GapNotApplicableRationale = z.string().trim().min(20).max(2000);

/** Én lagret merking per hull (ingrediens + dimensjon). */
export const GapNotApplicableMark = z.object({
  ingredientId: Id,
  dimension: IngredientGapDimension,
  reason: GapNotApplicableReason,
  rationale: GapNotApplicableRationale,
  status: GapNotApplicableStatus,
  /** Navnet på agentnøkkelen som merket (aldri selve nøkkelen). */
  markedBy: z.string().min(1),
  markedAt: IsoDateTime,
  reviewedBy: z.string().min(1).nullable(),
  reviewedAt: IsoDateTime.nullable(),
  reviewNote: z.string().min(1).nullable(),
});
export type GapNotApplicableMark = z.infer<typeof GapNotApplicableMark>;
