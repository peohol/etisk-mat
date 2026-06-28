import { z } from "zod";
import { Confidence, Id } from "./common";
import { IngredientCategory } from "./ingredient";

/**
 * Resultatet fra kanoniserings-agenten: skal en uttrukket ingrediensreferanse knyttes til en
 * EKSISTERENDE kanonisk ingrediens, opprettes som NY, eller sendes til manuell review?
 *
 * Bevisst todelt strategi (jf. agentarkitekturen): en streng maskinregel normaliserer tegnsetting,
 * bøyning og språkvarianter, og deretter foreslår modellen en semantisk merge-kandidat MED terskel.
 * Nakne LLM-merger uten terskler ville ødelagt ingrediensdatabasen, så `match_existing` krever en
 * `mergeConfidence` over en eksplisitt grense; ellers må avgjørelsen være `needs_review`.
 */

/** Laveste `mergeConfidence` som tillater en automatisk match mot eksisterende ingrediens. */
export const MIN_MERGE_CONFIDENCE = 0.7;

/** Avgjørelse fra kanoniserings-agenten. */
export const CanonicalizationDecision = z.enum(["match_existing", "create_new", "needs_review"]);
export type CanonicalizationDecision = z.infer<typeof CanonicalizationDecision>;

const IngredientCanonicalizationBase = z.object({
  decision: CanonicalizationDecision,
  /** Settes ved `match_existing`: id til den eksisterende kanoniske ingrediensen. */
  canonicalIngredientId: Id.optional(),
  /** Foreslått kanonisk navn på norsk bokmål (særlig ved `create_new`). */
  proposedNameNb: z.string().min(1).optional(),
  /** Aliaser/synonymer som bør legges til (f.eks. "vårløk"/"spring onion"). */
  aliasesToAdd: z.array(z.string().min(1)).default([]),
  /** Foreslåtte kategorier for ingrediensen. */
  categories: z.array(IngredientCategory).default([]),
  /** Normalisert form/tilstand når det er ernæringsmessig/funksjonelt viktig (f.eks. "revet", "tørket"). */
  stateNormalization: z.string().min(1).optional(),
  /** Merge-confidence i [0, 1]. */
  mergeConfidence: Confidence,
  /** Kort begrunnelse for avgjørelsen (norsk bokmål). */
  mergeReason: z.string().min(1),
  /** Flagg som bør utløse menneskelig review (f.eks. mulig feilidentitet). */
  reviewFlags: z.array(z.string().min(1)).default([]),
});

/**
 * Bygger et `IngredientCanonicalization`-skjema med en eksplisitt merge-terskel.
 *
 * Terskelen håndheves PÅ VALIDERING (ikke bare i prompten): en `match_existing` med
 * `mergeConfidence` under `minMergeConfidence` avvises, slik at en kaller som krever en strengere
 * grense (f.eks. 0.9) faktisk får den håndhevet. Standard er `MIN_MERGE_CONFIDENCE`.
 */
export function ingredientCanonicalizationSchema(
  minMergeConfidence: number = MIN_MERGE_CONFIDENCE,
) {
  return IngredientCanonicalizationBase.refine(
    (c) => c.decision !== "match_existing" || c.canonicalIngredientId !== undefined,
    {
      message: "decision 'match_existing' krever canonicalIngredientId.",
      path: ["canonicalIngredientId"],
    },
  )
    .refine((c) => c.decision !== "create_new" || c.proposedNameNb !== undefined, {
      message: "decision 'create_new' krever proposedNameNb.",
      path: ["proposedNameNb"],
    })
    .refine((c) => c.decision !== "match_existing" || c.mergeConfidence >= minMergeConfidence, {
      message: `'match_existing' krever mergeConfidence >= ${minMergeConfidence} (ellers 'needs_review'). Ingen aggressiv merge ved lav confidence.`,
      path: ["mergeConfidence"],
    });
}

/** Standard kanoniseringsskjema med domeneterskelen `MIN_MERGE_CONFIDENCE`. */
export const IngredientCanonicalization = ingredientCanonicalizationSchema();
export type IngredientCanonicalization = z.infer<typeof IngredientCanonicalizationBase>;

/**
 * Batch-kanonisering for ÉN oppskrift (pipelinens steg 8, ADR 0052/0056): én avgjørelse per
 * DISTINKT ingrediensreferanse i oppskriftsutkastet, i én modellkjøring (i stedet for én kjøring
 * per ingrediens – sparer tokens og rundturer i Routine-fil-håndtrykket).
 */
const RecipeCanonicalizationItemBase = IngredientCanonicalizationBase.extend({
  /** ingredientId slik den står i oppskriftsutkastet (f.eks. "ing-vegansk-kjottdeig"). */
  recipeIngredientId: Id,
});

/**
 * Legger merge-terskel-reglene (de samme som i enkeltskjemaet) på et batch-element.
 * `basePath` prefikser feilstiene (f.eks. ["decisions", 3]) så meldingene peker på riktig element.
 */
function addCanonicalizationIssues(
  value: z.infer<typeof RecipeCanonicalizationItemBase>,
  ctx: z.RefinementCtx,
  minMergeConfidence: number,
  basePath: (string | number)[],
): void {
  if (value.decision === "match_existing" && value.canonicalIngredientId === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [...basePath, "canonicalIngredientId"],
      message: "decision 'match_existing' krever canonicalIngredientId.",
    });
  }
  if (value.decision === "create_new" && value.proposedNameNb === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [...basePath, "proposedNameNb"],
      message: "decision 'create_new' krever proposedNameNb.",
    });
  }
  if (value.decision === "match_existing" && value.mergeConfidence < minMergeConfidence) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [...basePath, "mergeConfidence"],
      message: `'match_existing' krever mergeConfidence >= ${minMergeConfidence} (ellers 'needs_review'). Ingen aggressiv merge ved lav confidence.`,
    });
  }
  // Batch-tillegg: create_new-utkast skal kunne skrives som gyldig Ingredient, og Ingredient
  // krever kategori – så agenten må oppgi minst én.
  if (value.decision === "create_new" && value.categories.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [...basePath, "categories"],
      message: "decision 'create_new' krever minst én kategori (Ingredient-utkastet trenger den).",
    });
  }
}

const RecipeCanonicalizationResultBase = z.object({
  /** Én avgjørelse per distinkt ingredientId i oppskriften – dekningskravet håndheves av steget. */
  decisions: z.array(RecipeCanonicalizationItemBase).min(1),
});
export type RecipeCanonicalizationResult = z.infer<typeof RecipeCanonicalizationResultBase>;

/**
 * Bygger batch-skjemaet med eksplisitt merge-terskel (samme håndheving som enkeltskjemaet,
 * per element) + unikhetskrav på `recipeIngredientId` (én avgjørelse per referanse).
 */
export function recipeCanonicalizationResultSchema(
  minMergeConfidence: number = MIN_MERGE_CONFIDENCE,
) {
  return RecipeCanonicalizationResultBase.superRefine((result, ctx) => {
    const seen = new Set<string>();
    result.decisions.forEach((decision, index) => {
      addCanonicalizationIssues(decision, ctx, minMergeConfidence, ["decisions", index]);
      if (seen.has(decision.recipeIngredientId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["decisions", index, "recipeIngredientId"],
          message: `Duplikat avgjørelse for ${decision.recipeIngredientId} – én per referanse.`,
        });
      }
      seen.add(decision.recipeIngredientId);
    });
  });
}

/** Standard batch-skjema med domeneterskelen `MIN_MERGE_CONFIDENCE`. */
export const RecipeCanonicalizationResult = recipeCanonicalizationResultSchema();

/**
 * PER-LINJE-resultat av kanoniseringen, nøklet på oppskriftslinjens POSISJON (ikke kanonisk id).
 * Bygges deterministisk av kanoniseringssteget og persisteres som pipeline-artefakt, slik at review-
 * steget kan detektere usikre matcher med EKSAKT linje-attribusjon (ADR 0118). Posisjonsnøkkelen er
 * nødvendig fordi to ulike kildeingredienser kan matche SAMME kanoniske ingrediens med ulik confidence –
 * en `Map` nøklet på kanonisk id ville skjult den ene (Codex P1).
 */
export const CanonicalizationLineMatch = z.object({
  /** 0-basert indeks i den kanoniserte oppskriftens `ingredients`. */
  linePosition: z.number().int().nonnegative(),
  /** Linjens kanoniske ingrediens-id etter re-nøkling (match → eksisterende id; ny → utkast-id). */
  ingredientId: Id,
  /** match_existing eller create_new (needs_review stopper kandidaten før dette artefaktet skrives). */
  decision: z.enum(["match_existing", "create_new"]),
  /** Kanoniseringens merge-confidence for linjen, i [0, 1]. */
  mergeConfidence: Confidence,
  /** Kanoniseringens begrunnelse for linjen. */
  mergeReason: z.string().min(1),
  /** Eventuelle forbehold kanoniseringen reiste for linjen. */
  reviewFlags: z.array(z.string().min(1)).default([]),
});
export type CanonicalizationLineMatch = z.infer<typeof CanonicalizationLineMatch>;
