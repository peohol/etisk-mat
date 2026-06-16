import type { Ingredient, Recipe } from "@etisk-mat/domain";
import { isEnvironmentDocumentedHole } from "@etisk-mat/impact";
import type { PipelineStores } from "./steps";

/**
 * Fullstendighets-gaten (ADR 0089): deterministisk vurdering av om en kanonisert oppskrift har nok
 * KJERNEDATA til at en representativ skår kan beregnes. Holder retten tilbake (PARKERT,
 * `blocked_on_ingredients`) til dataene er fylt, i stedet for å produsere en skår på et tynt
 * grunnlag (f.eks. avokado uten ernæring + uløst masse). Parkering er IKKE admin-review: en parkert
 * kandidat kan re-inntas til `canonicalized` og sjekkes på nytt etter at hullene er fylt.
 *
 * Kjernedimensjonene en SUBSTANSIELL linje må ha (alt annet er best-effort og blokkerer ikke):
 *   - masse (vekt/volum): mengden må kunne løses kanonisk.
 *   - ernæring (health): minst ett godkjent ernæringsbevis (vann er unntatt – ernæringsmessig inert).
 *   - miljø (environment): minst ett godkjent miljøbevis ELLER at miljø er N/A for ingrediensen
 *     (dokumentert P&N-hull / ikke mappbar – kan ikke skaffes, så det skal ikke blokkere).
 *
 * Linjer som ER unntatt (blokkerer aldri): uspesifisert mengde (`unspecifiedQuantity`, f.eks. «salt
 * etter behov») og garnityr (`isGarnish`) – spor/valgfrie mengder som ikke bærer skåren.
 */

/** Hvilke kjernedimensjoner som mangler for én substansiell ingredienslinje. */
export interface IngredientGap {
  ingredientId: string;
  /** Lesbart navn (kanonisk navn hvis ingrediensen finnes, ellers id-en). */
  name: string;
  /** Manglende kjernedimensjoner (norsk: "masse", "ernæring", "miljø"). */
  missing: string[];
}

export interface ReadinessAssessment {
  /** True når INGEN substansiell linje mangler en kjernedimensjon. */
  ready: boolean;
  /** Kun linjer med ≥1 manglende kjernedimensjon. */
  gaps: IngredientGap[];
}

/**
 * Kan linjens masse løses kanonisk? Sant når `canonicalQuantity` er satt (g/ml/ts/ss avledes
 * deterministisk ved standardisering), eller når linjen er `stk` OG ingrediensen har en sporbar
 * standardvekt (`gramPerPiece`). Ellers er massen uløst (ADR 0006).
 */
function isMassResolvable(
  line: Recipe["ingredients"][number],
  ingredient: Ingredient | undefined,
): boolean {
  if (line.canonicalQuantity !== undefined) return true;
  if (line.displayUnit === "stk" && ingredient?.gramPerPiece !== undefined) return true;
  return false;
}

/** Ernæringsmessig inert vann (unntatt fra ernæringskravet). */
function isNutritionExempt(ingredient: Ingredient | undefined): boolean {
  return ingredient?.canonicalName.toLowerCase() === "vann";
}

/**
 * Er miljø N/A (ikke mulig å skaffe) for ingrediensen? Avgjøres av den AUTORITATIVE hull-listen
 * `isEnvironmentDocumentedHole` (`@etisk-mat/impact`): KUN dokumenterte hull (salt/pepper/krydder/
 * urter, smør/margarin, vann – og deres bøyninger) er N/A, for kun DE kan ikke skaffe miljøbevis.
 *
 * VIKTIG (ADR 0091): dette er strengere enn før. Tidligere ble «alt P&N ikke kunne mappe» behandlet
 * som N/A, men det var et hull i gaten: en ikke-mappbar ikke-hull-vare (f.eks. en feilkategorisert
 * høy-impact-ingrediens) slapp da forbi OG telte som NULL miljøbelastning. Nå: er varen ikke et
 * dokumentert hull og mangler miljøbevis, er det et ekte hull → retten PARKERES (i stedet for å
 * skåres på et kunstig lavt grunnlag). Bøynings-fiksen (ADR 0091) sørger for at belgvekster
 * (kikerter/linser/bønner) mapper riktig, så de ikke parkerer i utrengsmål. (Biodiversitet er
 * bevisst buntet inn i «miljø» for v1 – gates ikke separat; se ADR 0089.)
 */
function isEnvironmentNotApplicable(ingredient: Ingredient | undefined): boolean {
  if (ingredient === undefined) return false;
  return isEnvironmentDocumentedHole(ingredient.canonicalName);
}

/**
 * Vurderer hver SUBSTANSIELL ingredienslinje i en kanonisert oppskrift mot kjernedimensjonene
 * (masse + ernæring + miljø) og samler hullene. Deterministisk; ingen modellkall.
 */
export async function assessIngredientReadiness(
  recipe: Pick<Recipe, "ingredients">,
  stores: Pick<PipelineStores, "ingredients" | "evidence">,
): Promise<ReadinessAssessment> {
  const gaps: IngredientGap[] = [];

  for (const line of recipe.ingredients) {
    // Unntatte linjer (spor/garnityr) blokkerer aldri.
    if (line.unspecifiedQuantity === true || line.isGarnish === true) continue;

    const ingredient = await stores.ingredients.getById(line.ingredientId);
    const name = ingredient?.canonicalName ?? line.ingredientId;
    const missing: string[] = [];

    // Masse (vekt/volum).
    if (!isMassResolvable(line, ingredient)) missing.push("masse");

    // Ernæring (health) – vann er unntatt.
    if (!isNutritionExempt(ingredient)) {
      const nutrition = await stores.evidence.nutritionFor(line.ingredientId);
      if (nutrition.length === 0) missing.push("ernæring");
    }

    // Miljø (environment) – unntatt når miljø er N/A for ingrediensen.
    if (!isEnvironmentNotApplicable(ingredient)) {
      const environment = await stores.evidence.environmentFor(line.ingredientId);
      if (environment.length === 0) missing.push("miljø");
    }

    if (missing.length > 0) gaps.push({ ingredientId: line.ingredientId, name, missing });
  }

  return { ready: gaps.length === 0, gaps };
}

/**
 * Bygger den menneskelesbare parkeringsrapporten (norsk bokmål) fra hullene. Brukes som
 * kandidatens `lastError` og i CLI-/orkestrator-utdata, slik at repo-eier ser nøyaktig hvilke
 * ingredienser som mangler hvilke kjernedata før dataene fylles og retten kjøres på nytt.
 */
export function describeReadinessGaps(gaps: readonly IngredientGap[]): string {
  const perIngredient = gaps
    .map((gap) => `${gap.name} mangler ${gap.missing.join(", ")}`)
    .join("; ");
  return (
    `PARKERT (ufullstendige ingredienser): ${perIngredient}. ` +
    "Fyll dataene (acquire-gaps / kurater) og kjør på nytt."
  );
}
