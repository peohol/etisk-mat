import { z } from "zod";
import { Id } from "./common";
import { RecipeIngredient } from "./recipe";
import { RecipeStep } from "./recipeStep";

/**
 * Admin-overlegg for en oppskrift (ADR 0132, utvidet i ADR 0152).
 *
 * «Umiddelbar»-sporet i redigeringsflaten (mengde/enhet, slett ingrediens, legg til en ingrediens som
 * finnes i DB-en) lagrer den DETERMINISTISK redigerte ingredienslista her. Oppskriftsvisningen union-er
 * overlegget inn per forespørsel («DB vinner, bunt som fallback», som substitusjoner ADR 0124 og datalån
 * ADR 0131) og REGNER SKÅR PÅ NYTT fra den – admin overstyrer aldri skår (CLAUDE.md prinsipp 4/8).
 *
 * ADR 0152: overlegget bærer i tillegg valgfri PRESENTASJON – strukturerte steg (tekst, rekkefølge,
 * fase, utstyr per steg, timere), utstyrslisten og redigerbare detaljer (tittel/beskrivelse/porsjoner/
 * tid). Dette er ren presentasjon uten skåringspåvirkning (bortsett fra `servings`, som inngår i de
 * deterministiske per-porsjon-beregningene på lesetidspunktet). Admin redigerer dette direkte på
 * oppskriftssiden.
 *
 * Nøklet på oppskriftens visnings-/fixture-id (f.eks. «recipe-eggerore»): ÉT overlegg per oppskrift,
 * siste vinner. Hele ingredienslista/stegsettet lagres (erstatt-semantikk), ikke en diff – enklest for
 * lese-stien og robust mot at bunt-oppskriften endres.
 */

/** Redigerbare oppskriftsdetaljer (erstatt-semantikk per felt; utelatt felt = behold buntens verdi). */
export const RecipeDetailsOverride = z.object({
  title: z.string().min(1).optional(),
  /** Tom streng = fjern beskrivelsen (vis ingen); utelatt = behold buntens beskrivelse. */
  description: z.string().optional(),
  servings: z.number().int().positive().optional(),
  /** `null` = fjern tiden (vis ingen, også når bunten har en); utelatt = behold buntens tid. */
  totalTimeMinutes: z.number().int().positive().nullable().optional(),
});
export type RecipeDetailsOverride = z.infer<typeof RecipeDetailsOverride>;

/**
 * Valgfri presentasjonsdel av overlegget (ADR 0152). Feltene er uavhengige: et overlegg kan overstyre
 * bare stegene, bare utstyret, bare detaljene – eller alle. Minst ett felt må være satt (ellers utelates
 * hele `presentation`).
 */
export const RecipePresentationOverride = z
  .object({
    /** Hele det redigerte stegsettet (inkl. «finn fram»-stegene), erstatter buntens steg ved visning. */
    structuredSteps: z.array(RecipeStep).min(1).optional(),
    /** Hele den redigerte utstyrslisten (erstatt-semantikk). Tom liste = ingen utstyr. */
    equipment: z.array(z.string().min(1)).optional(),
    details: RecipeDetailsOverride.optional(),
  })
  .refine(
    (presentation) =>
      presentation.structuredSteps !== undefined ||
      presentation.equipment !== undefined ||
      presentation.details !== undefined,
    { message: "Presentasjonsoverlegget må overstyre minst ett felt." },
  );
export type RecipePresentationOverride = z.infer<typeof RecipePresentationOverride>;

export const RecipeOverride = z
  .object({
    recipeId: Id,
    /** Hele den redigerte ingredienslista (erstatter bunt-lista ved visning + re-skåring). */
    ingredients: z.array(RecipeIngredient).min(1),
    /** Valgfri presentasjon (steg/utstyr/detaljer, ADR 0152). Utelatt = bunt-presentasjonen beholdes. */
    presentation: RecipePresentationOverride.optional(),
    /** Best-effort aktør (innlogget admin-e-post), for provenans. Row-timestamps eies av DB-en. */
    updatedBy: z.string().min(1).optional(),
  })
  .superRefine((override, ctx) => {
    // Konsistens: overstyrte steg refererer ingredienslinjer PER POSISJON (ADR 0104). Posisjonene må
    // finnes i overleggets EGEN ingrediensliste – ellers ville visningen pekt på feil/ikke-eksisterende
    // linjer. (Buntens steg valideres ikke her; de droppes ved posisjonsbrudd i apply-laget.)
    const steps = override.presentation?.structuredSteps;
    if (!steps) return;
    const lineCount = override.ingredients.length;
    steps.forEach((step, stepIndex) => {
      step.ingredientRefs.forEach((ref, refIndex) => {
        if (ref.recipeIngredientPosition >= lineCount) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["presentation", "structuredSteps", stepIndex, "ingredientRefs", refIndex],
            message: `Steget refererer ingredienslinje ${ref.recipeIngredientPosition}, men overlegget har bare ${lineCount} linjer.`,
          });
        }
      });
    });
  });
export type RecipeOverride = z.infer<typeof RecipeOverride>;
