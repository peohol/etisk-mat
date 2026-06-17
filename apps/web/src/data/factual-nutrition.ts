import type { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import { sourcedDemoRecipe } from "@etisk-mat/example-data";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { estimateRecipeNutrientsPerServing, recipeScoresV1 } from "@etisk-mat/scoring";
import type { RecipeNutrientsPerServing, RecipeScoresV1Result } from "@etisk-mat/scoring";
import {
  agribalyseEcotoxEvidence,
  deduceBiodiversityEvidence,
  pooreNemecekEnvironmentEvidence,
} from "./sourced-impact";

// VIKTIG: Dette er en demo-oppskrift (eksempeldata), MEN næringstallene som vises er
// FAKTABASERTE: de er hentet fra Matvaretabellen (en menneskelig godkjent kilde, kun for
// ernæring) via den kontrollerte testimporten i `@etisk-mat/matvaretabellen`. Ingen tall er
// oppdiktet. Per-porsjon-mengdene beregnes av `estimateRecipeNutrientsPerServing` fra
// per-100g-bevisene, vektet etter masse og delt på antall porsjoner. Se ADR 0021/0023.
//
// Selve oppskriftsobjektet bor i @etisk-mat/example-data (delt med dev-seeden); beregningene her.
export { sourcedDemoRecipe };

// Fast tidsstempel for deterministiske skår-/seed-tester (= oppskriftens updatedAt).
const TIMESTAMP = sourcedDemoRecipe.updatedAt;

/** Slå opp en importert ingrediens (med kildebasert metadata) på id. */
const sourcedIngredientsById: ReadonlyMap<string, Ingredient> = new Map(
  matvaretabellenImport.ingredients.map((ingredient) => [ingredient.id, ingredient]),
);

/**
 * Grupper de importerte bevisene per ingrediens (subjektet bevisene gjelder). Inkluderer både
 * Matvaretabellen-næring (helse) og det kildebelagte miljøutvalget fra Poore & Nemecek, slik at
 * demo-oppskriften får BÅDE helse- og miljøskår etter den godkjente metodikken.
 */
const sourcedEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> = (() => {
  const byId = new Map<string, EvidenceItem[]>();
  for (const evidence of [
    ...matvaretabellenImport.evidence,
    ...pooreNemecekEnvironmentEvidence,
    ...agribalyseEcotoxEvidence,
    ...deduceBiodiversityEvidence,
  ]) {
    if (evidence.subjectType !== "ingredient" || evidence.subjectId === undefined) continue;
    const list = byId.get(evidence.subjectId) ?? [];
    list.push(evidence);
    byId.set(evidence.subjectId, list);
  }
  return byId;
})();

/** Faktabaserte per-porsjon-næringsmengder for demo-oppskriften (beregnet fra kildedata). */
export const sourcedNutritionPerServing: RecipeNutrientsPerServing =
  estimateRecipeNutrientsPerServing({
    recipe: sourcedDemoRecipe,
    ingredientsById: sourcedIngredientsById,
    evidenceByIngredientId: sourcedEvidenceByIngredientId,
  });

/**
 * Rettens skårer etter den GODKJENTE metodikken (helse/miljø `*-recipe@1.1.0`, ADR 0037/0096),
 * beregnet fra de samme
 * kildebelagte bevisene. Helse fra Matvaretabellen og miljø fra Poore & Nemecek får reelt grunnlag;
 * dyrevelferd er `not_applicable` (planteoppskrift). Fast tidsstempel for deterministiske seed-tester
 * (oppskriften er eksempeldata).
 */
export const sourcedRecipeScores: RecipeScoresV1Result = recipeScoresV1(
  {
    recipe: sourcedDemoRecipe,
    ingredientsById: sourcedIngredientsById,
    evidenceByIngredientId: sourcedEvidenceByIngredientId,
  },
  { computedAt: TIMESTAMP },
);

/** Kilden bak miljøbevisene (Poore & Nemecek) – for attribution i visningen (kildepolicy-krav). */
export const sourcedEnvironmentSource = pooreNemecekEnvironmentEvidence[0]?.source;

/**
 * Alle DISTINKTE miljøkilder som faktisk inngår i demo-skåren (P&N + AGRIBALYSE-økotoksisitet).
 * Avledet fra de aggregerte bevisene, slik at attribusjonen følger dataene som faktisk er i bruk
 * (Etalab-lisensen krever AGRIBALYSE-attribusjon der dens data vises).
 */
export const sourcedEnvironmentSources = (() => {
  const seen = new Set<string>();
  const out: NonNullable<EvidenceItem["source"]>[] = [];
  for (const list of sourcedEvidenceByIngredientId.values()) {
    for (const ev of list) {
      if (ev.dimension !== "environment" || !ev.source) continue;
      if (seen.has(ev.source.title)) continue;
      seen.add(ev.source.title);
      out.push(ev.source);
    }
  }
  return out;
})();

/** Visningsnavn for en importert ingrediens (faller tilbake til id om ukjent). */
export function sourcedIngredientName(ingredientId: string): string {
  return sourcedIngredientsById.get(ingredientId)?.canonicalName ?? ingredientId;
}

/** Kildemetadata bak næringstallene (samme kilde for alle bevisene i importen). */
export const sourcedNutritionSource = matvaretabellenImport.evidence[0]?.source;
