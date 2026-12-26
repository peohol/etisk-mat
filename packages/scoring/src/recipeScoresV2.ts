import {
  isMinorUseLine,
  type EvidenceItem,
  type Ingredient,
  type Recipe,
  type Score,
} from "@etisk-mat/domain";
import { resolveRecipeMassLines } from "./mass";
import { missingMassCaveats } from "./unresolvedWeight";
import { buildEffectiveRecipe } from "./subRecipeFlatten";
import { recipeHealthScoreV2 } from "./recipeHealthV2";
import { recipeEnvironment, type ResolvedLine } from "./recipeAggregateCommon";
import {
  computeRecipeWelfareV2,
  type RecipeWelfareLineV2,
  type RecipeWelfareV2Result,
} from "./recipeWelfareV2";
import { composeRecipeEthicsV2, recipeEthicsScoreV2 } from "./recipeEthicsV2";
import type { WelfarePolicy } from "./welfarePolicy";

/**
 * Oppskriftsskårer versjon 2 (`recipeScoresV2`, ADR 0175). Dimensjonsspesifikk aggregering fra
 * UNDERLIGGENDE data (aldri naivt snitt av ingrediensskårer):
 *
 *  - Helse: rettens næringsprofil per 100 g via `recipeHealthScoreV2` (`health-recipe@1.3.0`) – UENDRET.
 *  - Miljø: massevektet intensitet per kg (`environment-recipe@1.1.0`) – UENDRET, delt via
 *    `recipeAggregateCommon`.
 *  - Dyrevelferd: KALORIVEKTET POTENSMIDDEL (`welfare-recipe@2.1.0`). Plantebasert rett → 100;
 *    animalske ingredienser trekker ned etter kaloriandel og vurdert produksjonsvelferd. Mangler en
 *    ingrediens velferdsdata, holdes den utenfor eller låner skår (#756). Manglende vekt eller kalorier gir
 *    «Ikke vurdert» (aldri en tallverdi).
 *  - Etikk: FELLES formel (`ethics-recipe@2.0.0`, 0,30/0,35/0,35) for ALLE oppskrifter. Uvurdert
 *    dyrevelferd på en animalsk rett → ingen endelig etikkskår (null med forklaring), aldri planteformelen.
 *
 * Vedtatte valg (ADR 0037, videreført): publisert grunnlag PER 100 G; beregning fra RÅ råvarer med
 * tilberedningsforbehold; oppskrifter holdes ALDRI tilbake pga. manglende data (lav/ingen confidence +
 * caveats i stedet). Kaster aldri.
 */

export interface RecipeScoresV2Input {
  recipe: Recipe;
  ingredientsById: ReadonlyMap<string, Ingredient>;
  evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
  /**
   * Valgfritt oppslag for underoppskrifter (ADR 0120). Når oppgitt, flates `subRecipeId`-linjer ut til
   * underoppskriftens egne, masse-skalerte ingredienslinjer FØR skårene (inkl. kalorier og velferd)
   * aggregeres – så foreldrerettens skår bygger på de faktiske råvarene (prinsipp 8).
   */
  recipesById?: ReadonlyMap<string, Recipe>;
}

export interface RecipeScoresV2Options {
  /** Overstyr beregningstidspunktet (determinisme i tester). Default er faktisk tidspunkt. */
  computedAt?: string;
  /** Overstyr de vedtatte valgene for dyrevelferd (sammenligning av alternativer i tester). */
  welfarePolicy?: WelfarePolicy;
}

export interface RecipeScoresV2Result {
  /** Rettens helseskår per 100 g, eller null når ingen helsebevis ble brukt. */
  health: Score | null;
  /** Rettens miljøskår per 100 g, eller null når ingen miljøbevis ble brukt. */
  environment: Score | null;
  /** Rettens dyrevelferd (kalorivektet potensmiddel, `welfare-recipe@2.1.0`). */
  welfare: RecipeWelfareV2Result;
  /** Rettens etikkskår (krever vurdert helse + miljø + dyrevelferd; null ellers, med årsak under). */
  ethics: Score | null;
  ethicsUnavailableReason?: string;
  /** Etiske veto-markører (fra ingredienser med kritiske velferdsfunn) – mater publiserings-gaten. */
  ethicsVetoes: { ingredientId: string; vetoReasons: string[] }[];
  /** Andel linjer som fikk masse (masse for uløste linjer er ukjent). */
  massCoverage: number;
}

/** Ingrediensens kcal per 100 g fra helsebevis (per_100g, unit `kcal`), eller undefined. */
function kcalPer100gOf(
  evidence: readonly EvidenceItem[],
  ingredientId: string,
): number | undefined {
  for (const ev of evidence) {
    if (ev.subjectType !== "ingredient" || ev.subjectId !== ingredientId) continue;
    if (ev.dimension !== "health" || ev.valueBasis !== "per_100g") continue;
    if (ev.valueUnit !== "kcal" || ev.value === undefined) continue;
    return Math.max(0, ev.value);
  }
  return undefined;
}

/**
 * Beregner oppskriftsskårene (`recipeScoresV2`). Kaster aldri – manglende data gir null-skårer / «Ikke
 * vurdert», lav confidence og forklarende caveats; retten holdes aldri tilbake.
 */
export function recipeScoresV2(
  input: RecipeScoresV2Input,
  options: RecipeScoresV2Options = {},
): RecipeScoresV2Result {
  const { ingredientsById, evidenceByIngredientId } = input;
  const computedAt = options.computedAt ?? new Date().toISOString();

  // Underoppskrift-utflating (ADR 0120): flat ut FØR aggregering, så kalorier/velferd/miljø bygger på de
  // faktiske råvarene (prinsipp 8). Helse-skåren flater ut selv via recipesById-gjennomstrømmingen.
  const flattened = input.recipesById
    ? buildEffectiveRecipe(input.recipe, { recipesById: input.recipesById, ingredientsById })
    : null;
  const recipe = flattened?.effectiveRecipe ?? input.recipe;
  const subRecipeCaveats = flattened?.caveats ?? [];

  const massLines = resolveRecipeMassLines(recipe, ingredientsById);
  const lines: ResolvedLine[] = [];
  for (const resolved of massLines.resolvedMassLines) {
    const ingredient = ingredientsById.get(resolved.ingredientId);
    if (!ingredient) continue;
    lines.push({
      ingredient,
      evidence: evidenceByIngredientId.get(ingredient.id) ?? [],
      massGrams: resolved.grams,
    });
  }
  const totalMass = lines.reduce((sum, line) => sum + line.massGrams, 0);
  const massCoverage = massLines.totalLines === 0 ? 0 : lines.length / massLines.totalLines;
  const massCaveats = [...subRecipeCaveats, ...missingMassCaveats(massLines, ingredientsById)];

  // Helse (`health-recipe@1.3.0`) – uendret; flater ut selv via recipesById-gjennomstrømmingen.
  const health = recipeHealthScoreV2(
    {
      recipe: input.recipe,
      ingredientsById,
      evidenceByIngredientId,
      recipesById: input.recipesById,
    },
    { computedAt },
  );
  // Miljø (`environment-recipe@1.1.0`) – uendret, delt via recipeAggregateCommon.
  const environment =
    totalMass > 0 ? recipeEnvironment(recipe, lines, totalMass, massCaveats, computedAt) : null;

  // Dyrevelferd (`welfare-recipe@2.1.0`): kalorivektet potensmiddel. Kandidatlinjene dekker BÅDE de
  // masse-løste OG de uløste linjene, så en animalsk ingrediens uten løst masse (→ ingen kaloriandel)
  // fanges som «Ikke vurdert» i stedet for å bli oversett.
  const welfareLines: RecipeWelfareLineV2[] = [];
  for (const resolved of massLines.resolvedMassLines) {
    const evidence = evidenceByIngredientId.get(resolved.ingredientId) ?? [];
    welfareLines.push({
      ingredientId: resolved.ingredientId,
      ingredient: ingredientsById.get(resolved.ingredientId),
      massGrams: resolved.grams,
      kcalPer100g: kcalPer100gOf(evidence, resolved.ingredientId),
      evidence,
    });
  }
  for (const unresolved of massLines.unresolvedMassLines) {
    welfareLines.push({
      ingredientId: unresolved.ingredientId,
      ingredient: ingredientsById.get(unresolved.ingredientId),
      massGrams: undefined,
      kcalPer100g: undefined,
      evidence: evidenceByIngredientId.get(unresolved.ingredientId) ?? [],
      // Mengdeløs pynt, stekefett eller smakssetting (ADR 0054) er neglisjerbar: en slik animalsk linje
      // holdes utenfor kaloriberegningen i stedet for å blokkere hele velferdsvurderingen. En animalsk
      // hovedingrediens uten mengde er et reelt hull (#714).
      negligible:
        unresolved.reason === "unspecified_quantity" &&
        isMinorUseLine(recipe.ingredients[unresolved.lineIndex]!),
    });
  }
  const welfare = computeRecipeWelfareV2(welfareLines, {
    computedAt,
    recipeId: recipe.id,
    recipeIsExampleData: recipe.isExampleData,
    massCoverage,
    extraCaveats: massCaveats,
    ...(options.welfarePolicy ? { policy: options.welfarePolicy } : {}),
    ...(health && environment
      ? {
          ethicsValueOf: (welfareValue: number) =>
            composeRecipeEthicsV2({
              healthValue: health.value,
              environmentValue: environment.value,
              welfareValue,
              healthConfidence: health.confidence,
              environmentConfidence: environment.confidence,
              welfareConfidence: 1,
            }).value,
        }
      : {}),
  });

  // Etiske vetoer fra kritiske velferdsflagg – knyttet til ingrediens-id-ene. Videreføres også når
  // rettens samlede dyrevelferd er «Ikke vurdert»: et dokumentert kritisk velferdsfunn på én animalsk
  // ingrediens skal nå publiserings-gaten selv om en ANNEN ingrediens mangler data (ADR 0175, Codex P2).
  const ethicsVetoes: { ingredientId: string; vetoReasons: string[] }[] =
    welfare.criticalFlagsByIngredient.map((entry) => ({
      ingredientId: entry.ingredientId,
      vetoReasons: entry.flags,
    }));

  // Etikk krever vurdert helse + miljø + dyrevelferd. Uvurdert dyrevelferd på en animalsk rett gir ingen
  // endelig etikkskår (aldri planteformelen som nødløsning) – null med forklaring, men retten vises.
  let ethics: Score | null = null;
  let ethicsUnavailableReason: string | undefined;
  if (!health || !environment) {
    ethicsUnavailableReason =
      "Etikk krever rettens helse- og miljøskår; en eller begge mangler datagrunnlag.";
  } else if (!welfare.assessed) {
    ethicsUnavailableReason = `Etikk krever vurdert dyrevelferd. ${welfare.reason}`;
  } else {
    ethics = recipeEthicsScoreV2({
      recipeId: recipe.id,
      recipeIsExampleData: recipe.isExampleData,
      health,
      environment,
      welfare,
      massCaveats,
      computedAt,
    });
  }

  return {
    health,
    environment,
    welfare,
    ethics,
    ethicsUnavailableReason,
    ethicsVetoes,
    massCoverage,
  };
}
