import type { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import { Recipe } from "@etisk-mat/domain";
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

const TIMESTAMP = "2026-06-09T00:00:00.000Z";

/** Oppskriftsingrediens oppgitt i gram (kanonisk = visning, ingen tetthet/omregning nødvendig). */
function gramLine(ingredientId: string, grams: number, note?: string) {
  return {
    ingredientId,
    displayQuantity: grams,
    displayUnit: "g" as const,
    canonicalQuantity: grams,
    canonicalUnit: "g" as const,
    optional: false,
    ...(note ? { note } : {}),
  };
}

/**
 * Demo-oppskrift som bruker de fire importerte Matvaretabellen-ingrediensene som inngår i en
 * gryte. Mengdene er i gram slik at masse løses direkte (ingen tetthet kreves), og hver linje har
 * kildebelagte næringsbevis. Selve oppskriften er `isExampleData: true` (konstruert demo).
 */
export const sourcedDemoRecipe: Recipe = Recipe.parse({
  id: "recipe-mvt-linsegryte",
  title: "Rød linsegryte med tofu og gulrot",
  slug: "rod-linsegryte-tofu-gulrot-faktagrunnlag",
  description:
    "Demo-oppskrift der per-porsjon-næringsinnholdet er beregnet fra Matvaretabellen (godkjent " +
    "kilde for ernæring). Selve oppskriften er eksempeldata; næringstallene er faktabaserte.",
  servings: 4,
  totalTimeMinutes: 35,
  pricePerServingNok: 18,
  ingredients: [
    gramLine("ing-mvt-rode-linser", 200, "tørre, skylles"),
    gramLine("ing-mvt-gulrot", 150, "i terninger"),
    gramLine("ing-mvt-tofu", 150, "i terninger"),
    gramLine("ing-mvt-rapsolje", 15, "til steking"),
  ],
  equipment: ["Kjele", "Skjærebrett", "Kniv"],
  preparationSteps: [
    "Skyll de røde linsene godt.",
    "Skjær gulrot og tofu i terninger.",
  ],
  cookingSteps: [
    "Varm rapsoljen i en kjele på middels varme.",
    "Tilsett gulrot i terninger og surr et par minutter.",
    "Tilsett tofu i terninger og surr videre.",
    "Tilsett linser og vann, og la det småkoke til alt er mørt.",
  ],
  steps: [
    "Skyll de røde linsene godt.",
    "Skjær gulrot og tofu i terninger.",
    "Varm rapsoljen i en kjele på middels varme.",
    "Tilsett gulrot i terninger og surr et par minutter.",
    "Tilsett tofu i terninger og surr videre.",
    "Tilsett linser og vann, og la det småkoke til alt er mørt.",
  ],
  source: {
    id: "src-demo-mvt-linsegryte",
    sourceType: "manual_entry",
    title: "Eksempeloppskrift (intern demodata)",
    retrievedAt: TIMESTAMP,
    notes: "Eksempeldata – ikke en publisert oppskrift. Næringstall fra Matvaretabellen.",
  },
  tags: ["eksempel", "faktagrunnlag", "middag"],
  isExampleData: true,
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
});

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
 * Rettens skårer etter den GODKJENTE metodikken (*-recipe@1.0.0, ADR 0037), beregnet fra de samme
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
