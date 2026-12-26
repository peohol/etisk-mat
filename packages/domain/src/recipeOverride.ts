import { z } from "zod";
import { Id } from "./common";
import { Recipe, RecipeIngredient } from "./recipe";
import { RecipeStep } from "./recipeStep";
import { alignStepIngredientRefs, isGatherStep } from "./recipeStepEditing";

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

// Anvendelsen av overlegget: ÉN regel for nettsiden, agent-API-et (`get_recipe`) og fasittesten, så alle
// ser den oppskriften leseren får (#649). Rene funksjoner; lesingen fra databasen skjer hos kalleren.

/**
 * Bevarer overlegget ingrediens-POSISJONENE? De strukturerte stegene (ADR 0104) refererer ingredienser
 * per posisjon, så et overlegg som FJERNER eller omrokerer linjer ville gjort de posisjonsbaserte
 * `ingredientRefs` ugyldige. Mengde-/enhetsendringer (samme `ingredientId` per posisjon) og rene TILLEGG
 * på slutten bevarer posisjonene; alt annet gjør det ikke. Ren funksjon (array-basert).
 */
export function overridePreservesIngredientPositions(
  original: readonly RecipeIngredient[],
  override: readonly RecipeIngredient[],
): boolean {
  if (override.length < original.length) return false;
  return original.every((line, i) => override[i]?.ingredientId === line.ingredientId);
}

/** Navnet på en ingrediens, eller undefined når den er ukjent. */
export type IngredientNameLookup = (ingredientId: string) => string | undefined;

/**
 * Returnerer oppskriften med overleggets innhold (erstatt-semantikk). Skår/næring/pris regnes på nytt av
 * `pipelineRecipeView` fra den nye ingredienslista – admin overstyrer aldri skår.
 *
 * Steg: OVERSTYRTE steg (ADR 0152) brukes alltid – de er validert mot overleggets egen ingrediensliste.
 * Da regenereres også den flate fallback-listen (`steps`) fra instruksjonsstegenes tekster, og buntens
 * fase-tekster tømmes, så ingen visningsvei viser utdatert innhold. UTEN steg-overstyring beholdes
 * buntens strukturerte steg KUN når ingrediens-posisjonene er bevart (se over); ellers slippes de, og
 * visningen faller tilbake til de flate stegene (unngår feilpekende steg-refs).
 *
 * Ingrediensene i overstyrte steg følger teksten (`alignStepIngredientRefs`), derfor trengs navnene.
 *
 * Re-validerer mot `Recipe` (overleggets deler er allerede validerte domeneobjekter).
 */
export function applyRecipeOverride(
  recipe: Recipe,
  override: RecipeOverride,
  ingredientName: IngredientNameLookup,
): Recipe {
  const preserves = overridePreservesIngredientPositions(recipe.ingredients, override.ingredients);
  const presentation = override.presentation;
  const overriddenSteps =
    presentation?.structuredSteps &&
    alignStepIngredientRefs(
      presentation.structuredSteps,
      override.ingredients.map((line) => ingredientName(line.ingredientId)),
    );
  const details = presentation?.details;

  const flatSteps = overriddenSteps
    ?.filter((step) => !isGatherStep(step))
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((step) => step.text);

  return Recipe.parse({
    ...recipe,
    // Redaktørens mengder gjelder slik de står, også når antallet porsjoner endres samtidig (#674).
    ingredients: override.ingredients.map(({ gramPerServing: _portion, ...line }) => line),
    ...(overriddenSteps
      ? {
          structuredSteps: overriddenSteps,
          steps: flatSteps && flatSteps.length > 0 ? flatSteps : recipe.steps,
          preparationSteps: [],
          cookingSteps: [],
        }
      : preserves
        ? {}
        : { structuredSteps: undefined }),
    ...(presentation?.equipment !== undefined ? { equipment: presentation.equipment } : {}),
    ...(details?.title !== undefined ? { title: details.title } : {}),
    ...(details?.description !== undefined
      ? { description: details.description === "" ? undefined : details.description }
      : {}),
    // Setter redaktøren et annet antall, gjelder det i stedet for kildens intervall.
    ...(details?.servings !== undefined && details.servings !== recipe.servings
      ? { servings: details.servings, servingsRange: undefined }
      : {}),
    // `null` = eksplisitt fjernet tid (Codex P2 på #456): overstyr buntens tid med «ingen».
    ...(details?.totalTimeMinutes !== undefined
      ? { totalTimeMinutes: details.totalTimeMinutes ?? undefined }
      : {}),
  });
}

/** Anvender overlegget for oppskriften hvis det finnes, ellers returnerer den uendret. Ren funksjon. */
export function applyRecipeOverrideIfAny(
  recipe: Recipe,
  overridesByRecipeId: ReadonlyMap<string, RecipeOverride>,
  ingredientName: IngredientNameLookup,
): Recipe {
  const override = overridesByRecipeId.get(recipe.id);
  return override ? applyRecipeOverride(recipe, override, ingredientName) : recipe;
}
