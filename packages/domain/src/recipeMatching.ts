import type { IngredientCategory } from "./ingredient";
import {
  EMPTY_INGREDIENT_PREFERENCES,
  type IngredientPreferences,
  type SubstitutionRule,
} from "./ingredientPreferences";

/**
 * «Hva kan jeg lage?» – rangerer oppskrifter etter hvor godt et sett TILGJENGELIGE ingredienser
 * dekker dem, og tar hensyn til brukerens utelatelser og erstatninger.
 *
 * Rent, lagringsuavhengig. Jobber med minimale «-Like»-typer slik at både domene-`Recipe`/`Ingredient`
 * og visningsmodeller kan mates inn uten kobling.
 */

/** Minimal oppskrift-form matchingen trenger. */
export interface MatchRecipeLike {
  id: string;
  ingredients: { ingredientId: string; optional?: boolean }[];
}

/** Minimal ingrediens-form (for kategori-oppslag). */
export interface MatchIngredientLike {
  id: string;
  category: IngredientCategory;
}

export interface RecipeMatch {
  recipeId: string;
  /** Andel av PÅKREVDE ingredienser som er dekket (tilgjengelig eller erstattet), i `[0, 1]`. */
  coverage: number;
  requiredCount: number;
  /** Påkrevde ingredienser som er direkte tilgjengelige. */
  available: string[];
  /** Påkrevde ingredienser som er dekket via en erstatning. */
  substituted: { ingredientId: string; withIngredientId: string }[];
  /** Påkrevde ingredienser som mangler (verken tilgjengelig eller erstattelig). */
  missing: string[];
  /** Valgfrie ingredienser som er utelatt av preferanser (ignoreres). */
  excludedOptional: string[];
}

function isExcluded(
  ingredientId: string,
  category: IngredientCategory | undefined,
  prefs: IngredientPreferences,
): boolean {
  if (prefs.excludedIngredientIds.includes(ingredientId)) return true;
  if (category !== undefined && prefs.excludedCategories.includes(category)) return true;
  return false;
}

/** Finn en tilgjengelig erstatning for en ingrediens (per id- eller kategori-regel). */
function findSubstitute(
  ingredientId: string,
  category: IngredientCategory | undefined,
  prefs: IngredientPreferences,
  available: ReadonlySet<string>,
  categoryOf: (id: string) => IngredientCategory | undefined,
): string | undefined {
  const matches = (rule: SubstitutionRule): boolean =>
    rule.fromIngredientId === ingredientId ||
    (rule.fromCategory !== undefined && rule.fromCategory === category);
  for (const rule of prefs.substitutions) {
    if (!matches(rule)) continue;
    // Et alternativ må være tilgjengelig OG ikke selv være utelatt («aldri vil ha»-semantikken).
    const alt = rule.toIngredientIds.find(
      (id) => available.has(id) && !isExcluded(id, categoryOf(id), prefs),
    );
    if (alt !== undefined) return alt;
  }
  return undefined;
}

/**
 * Rangerer oppskrifter etter dekning gitt tilgjengelige ingredienser + preferanser.
 * Sortering: høyest dekning først, så færrest manglende, så stabil på recipeId.
 */
export function matchRecipesByPantry(args: {
  recipes: readonly MatchRecipeLike[];
  availableIngredientIds: readonly string[];
  ingredientsById: ReadonlyMap<string, MatchIngredientLike>;
  preferences?: IngredientPreferences;
}): RecipeMatch[] {
  const prefs = args.preferences ?? EMPTY_INGREDIENT_PREFERENCES;
  const available = new Set(args.availableIngredientIds);
  const categoryOf = (id: string): IngredientCategory | undefined =>
    args.ingredientsById.get(id)?.category;

  const matches: RecipeMatch[] = args.recipes.map((recipe) => {
    const result: RecipeMatch = {
      recipeId: recipe.id,
      coverage: 0,
      requiredCount: 0,
      available: [],
      substituted: [],
      missing: [],
      excludedOptional: [],
    };
    for (const line of recipe.ingredients) {
      const category = categoryOf(line.ingredientId);
      const excluded = isExcluded(line.ingredientId, category, prefs);
      const directlyAvailable = available.has(line.ingredientId) && !excluded;

      if (line.optional) {
        // Valgfrie teller ikke som krav. Utelatte valgfrie noteres bare for åpenhet.
        if (excluded) result.excludedOptional.push(line.ingredientId);
        continue;
      }

      result.requiredCount += 1;
      if (directlyAvailable) {
        result.available.push(line.ingredientId);
        continue;
      }
      const substitute = findSubstitute(line.ingredientId, category, prefs, available, categoryOf);
      if (substitute !== undefined) {
        result.substituted.push({ ingredientId: line.ingredientId, withIngredientId: substitute });
        continue;
      }
      result.missing.push(line.ingredientId);
    }
    const covered = result.available.length + result.substituted.length;
    result.coverage = result.requiredCount === 0 ? 1 : covered / result.requiredCount;
    return result;
  });

  return matches.sort(
    (a, b) =>
      b.coverage - a.coverage ||
      a.missing.length - b.missing.length ||
      a.recipeId.localeCompare(b.recipeId),
  );
}
