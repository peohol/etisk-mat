import {
  detectAllergensKeepingImported,
  mergeAllergens,
  tokenizeIngredientName,
  type Allergen,
} from "./allergen";
import { animalOriginOf } from "./animalOrigin";
import type { Ingredient } from "./ingredient";
import {
  BREAD,
  contentTokens,
  hasUnknownContent,
  isNamedPlantBased,
  matchesNameRule,
  type NameRule,
} from "./ingredientNameRules";

/**
 * Allergenene i en rett, med det vi vet holdt fra hverandre fra det vi ikke vet (issue #722): sikre
 * allergener, varer der innholdet varierer mellom merker, og varer med ukjent innhold. Ordet «kan
 * inneholde» brukes ikke, fordi det på matvarer betyr utilsiktede spor.
 */

/** Varer der noen merker har et allergen som ingrediens, med de vanligste allergenene først. */
const VARYING_ALLERGENS: readonly { rule: NameRule; allergens: readonly Allergen[] }[] = [
  // Talt av Kunnskap blant 123 loffvarer med ingrediensliste (#722).
  { rule: BREAD, allergens: ["melk", "soya", "egg", "sesam"] },
  // Soyasaus brygges oftest med hvete; tamari er uten.
  { rule: { keywords: ["soyasaus", "teriyaki", "hoisin"] }, allergens: ["gluten"] },
  { rule: { keywords: ["sjømat"] }, allergens: ["skalldyr", "bløtdyr", "fisk"] },
];

const ANIMAL_ALLERGENS: ReadonlySet<Allergen> = new Set([
  "melk",
  "egg",
  "fisk",
  "skalldyr",
  "bløtdyr",
]);

/**
 * Sikkert plantebasert, men ukjent hva: grønnsaksbuljong har ofte selleri, og plantebasert kjøtterstatning
 * ofte soya eller hvete.
 */
const UNKNOWN_PLANT_CONTENT: NameRule = {
  keywords: ["buljong", "grønnsaksfond", "grønnsakskraft", "soppfond", "soppkraft", "plantebasert"],
};

/** «Tacokrydder», «grillkrydder»: en blanding, i motsetning til «krydder» som eget ord. */
const SPICE_MIX = /[\p{L}]krydder$/u;

export interface VaryingAllergens {
  /** Varens navn slik det står i oppskriften, med liten forbokstav. */
  name: string;
  allergens: Allergen[];
}

export interface RecipeAllergens {
  /** Allergener retten sikkert inneholder. */
  certain: Allergen[];
  /** Varer der noen merker inneholder allergenene. */
  varying: VaryingAllergens[];
  /** Navn på varer der vi ikke vet hvilke allergener de inneholder. */
  unknown: string[];
}

type AllergenSource = Pick<
  Ingredient,
  "canonicalName" | "category" | "allergens" | "animalOrigin" | "diet"
>;

export interface RecipeAllergenItem {
  /** Navnet som vises når ingrediensen ikke finnes. */
  name: string;
  /** Ingrediensen med redaktørens navn og kategori. Mangler den, er innholdet ukjent. */
  ingredient?: AllergenSource;
  /** Ingrediensen slik den ble importert, så et nytt navn aldri skjuler et allergen. */
  imported?: Pick<Ingredient, "canonicalName" | "category">;
  aliases?: readonly string[];
}

function varyingAllergensIn(tokens: readonly string[]): Allergen[] {
  const plantBased = isNamedPlantBased(tokens);
  return VARYING_ALLERGENS.filter(({ rule }) => matchesNameRule(rule, tokens))
    .flatMap(({ allergens }) => allergens)
    .filter((allergen) => !plantBased || !ANIMAL_ALLERGENS.has(allergen));
}

function hasUnknownAllergens(tokens: readonly string[]): boolean {
  return hasUnknownContent(tokens) || matchesNameRule(UNKNOWN_PLANT_CONTENT, tokens);
}

const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];

/** Allergenene i en rett med disse ingrediensene. Ren og deterministisk. */
export function recipeAllergensOf(items: readonly RecipeAllergenItem[]): RecipeAllergens {
  const certain = mergeAllergens(
    items.map(({ ingredient, imported, aliases }) =>
      ingredient === undefined
        ? []
        : detectAllergensKeepingImported(
            {
              canonicalName: ingredient.canonicalName,
              category: ingredient.category,
              allergens: ingredient.allergens,
              aliases,
            },
            imported,
          ),
    ),
  );
  const varying = new Map<string, Allergen[]>();
  const unknown: string[] = [];
  for (const { name, ingredient, imported } of items) {
    const shownName = (ingredient?.canonicalName ?? name).toLocaleLowerCase("nb");
    if (ingredient === undefined) {
      unknown.push(shownName);
      continue;
    }
    // En eksplisitt allergenvurdering er fasit: da er ingenting usikkert.
    if (ingredient.allergens !== undefined) continue;
    const names = [ingredient.canonicalName, ...(imported ? [imported.canonicalName] : [])];
    const tokenLists = names.map(contentTokens);
    if (
      tokenLists.some(hasUnknownAllergens) ||
      names.some((n) => tokenizeIngredientName(n).some((token) => SPICE_MIX.test(token))) ||
      animalOriginOf(ingredient) === "uncertain"
    ) {
      unknown.push(shownName);
      continue;
    }
    // Det retten uansett inneholder, trenger ikke et forbehold.
    const allergens = unique(tokenLists.flatMap(varyingAllergensIn)).filter(
      (allergen) => !certain.includes(allergen),
    );
    if (allergens.length > 0) varying.set(shownName, allergens);
  }
  return {
    certain,
    varying: [...varying].map(([name, allergens]) => ({ name, allergens })),
    unknown: unique(unknown),
  };
}

/** Kan vi ikke utelukke at retten inneholder et av allergenene? Brukes når noen velger dem bort. */
export function mayContainAnyAllergen(
  recipe: RecipeAllergens,
  avoided: readonly Allergen[],
): boolean {
  if (avoided.length === 0) return false;
  if (recipe.unknown.length > 0) return true;
  return [recipe.certain, ...recipe.varying.map((item) => item.allergens)].some((allergens) =>
    allergens.some((allergen) => avoided.includes(allergen)),
  );
}

export interface AllergenNote {
  label: string;
  text: string;
}

const orList = new Intl.ListFormat("nb", { type: "disjunction" });
const andList = new Intl.ListFormat("nb", { type: "conjunction" });

/** Forbeholdene som vises sammen med de sikre allergenene, på norsk bokmål. */
export function allergenNotesNb({ varying, unknown }: RecipeAllergens): AllergenNote[] {
  const notes = varying.map(({ name, allergens }) => ({
    label: "Varierer mellom merker",
    text: `Noen typer ${name} inneholder ${orList.format(allergens)}. Sjekk pakken.`,
  }));
  if (unknown.length === 0) return notes;
  return [
    ...notes,
    {
      label: "Ukjent innhold",
      text: `Vi vet ikke hvilke allergener ${andList.format(unknown)} inneholder. Sjekk pakken.`,
    },
  ];
}
