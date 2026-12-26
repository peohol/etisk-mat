import { detectAllergens } from "./allergen";
import {
  AnimalOrigin,
  isAnimalCategory,
  type Ingredient,
  type IngredientCategory,
} from "./ingredient";
import {
  BREAD,
  contentTokens,
  hasUnknownContent,
  isNamedPlantBased,
  isUnrecognizedName,
  matchesNameRule,
  type NameRule,
} from "./ingredientNameRules";

/**
 * Animalsk opphav per ingrediens (issue #714): den ene regelen bak kostmerkene (vegansk/vegetarisk),
 * dyrevelferden og velferdshullene.
 *
 * Kategorien alene er ikke nok: honning er en tørrvare og majones en saus, men begge er animalske.
 * Opphavet leses derfor også av navnet, på samme måte som allergenene, så en ny ingrediens
 * klassifiseres i det øyeblikket den finnes. Egg, melk, fisk, skalldyr og bløtdyr kommer fra
 * allergenregelen; her står bare det som ikke er et allergen.
 *
 * Grensen mot kategorien: `isAnimalCategory` styrer fortsatt det som gjelder varer som er ETT dyreslag
 * alene (kildedyr, fiskens strenge modell). En sammensatt vare som majones arver ikke velferdstallet
 * for egg, fordi nesten alle kaloriene kommer fra oljen.
 */

/** Allergener som bare finnes i animalske råvarer. Egg og melk er forenlig med vegetarisk kost. */
const VEGETARIAN_ALLERGENS = ["egg", "melk"] as const;
const NON_VEGETARIAN_ALLERGENS = ["fisk", "skalldyr", "bløtdyr"] as const;

const VEGETARIAN_CATEGORIES: ReadonlySet<IngredientCategory> = new Set(["egg", "meieri"]);

/** Kjøtt- og fiskeprodukter i andre kategorier (gelatin, smult, tran, kraft og ferdigvarer). */
const MEAT_AND_FISH: NameRule = {
  keywords: [
    "gelatin",
    "smult",
    "talg",
    "spekk",
    "andefett",
    "gåsefett",
    "margbein",
    "kjøtt",
    "biff",
    "karbonade",
    "kylling",
    "kalkun",
    "høne",
    "hønse",
    "okse",
    "kalve",
    "storfe",
    "svin",
    "lamme",
    "bacon",
    "skinke",
    "pølse",
    "salami",
    "pepperoni",
    "chorizo",
    "pancetta",
    "prosciutto",
    "guanciale",
    "foie gras",
    "leverpostei",
    "bolognese",
    "marshmallow",
    "skagen",
    "tran",
  ],
  excludePrefixes: [
    "bifftomat",
    "bønnekarbonade",
    "flamme",
    "fruktkjøtt",
    "kokoskjøtt",
    "oksehjertetomat",
    "pølsebrød",
    "smultring",
    "soyapølse",
    "tranebær",
    "trans",
  ],
};

const HONEY: NameRule = { keywords: ["honning"], excludePrefixes: ["honningmelon"] };

type AnimalOriginInput = Pick<
  Ingredient,
  "canonicalName" | "category" | "allergens" | "animalOrigin" | "diet"
>;

/**
 * Ingrediensens animalske opphav. En animalsk kategori vinner alltid; deretter en eksplisitt vurdering
 * (`animalOrigin`, så `diet`); ellers leses det av allergener og navn. Ren og deterministisk.
 */
export function animalOriginOf(ingredient: AnimalOriginInput): AnimalOrigin {
  if (isAnimalCategory(ingredient.category)) {
    return VEGETARIAN_CATEGORIES.has(ingredient.category) ? "vegetarian" : "non_vegetarian";
  }
  if (ingredient.animalOrigin !== undefined) return ingredient.animalOrigin;
  if (ingredient.diet !== undefined) {
    if (ingredient.diet.vegansk) return "none";
    return ingredient.diet.vegetarisk ? "vegetarian" : "non_vegetarian";
  }

  const tokens = contentTokens(ingredient.canonicalName);
  if (isNamedPlantBased(tokens)) return "none";
  // En eksplisitt allergenvurdering overstyrer navnet, som i `detectAllergens`.
  const allergens = new Set(
    ingredient.allergens ?? detectAllergens({ canonicalName: tokens.join(" ") }),
  );
  if (
    NON_VEGETARIAN_ALLERGENS.some((a) => allergens.has(a)) ||
    matchesNameRule(MEAT_AND_FISH, tokens)
  ) {
    return "non_vegetarian";
  }
  if (VEGETARIAN_ALLERGENS.some((a) => allergens.has(a)) || matchesNameRule(HONEY, tokens)) {
    return "vegetarian";
  }
  if (hasUnknownContent(tokens)) return "uncertain";
  if (matchesNameRule(BREAD, tokens)) return "varies";
  return isUnrecognizedName(ingredient.category, tokens) ? "uncertain" : "none";
}

/** Fra uten til sikkert animalsk (rekkefølgen i `AnimalOrigin`). */
const STRICTNESS: readonly AnimalOrigin[] = AnimalOrigin.options;

/** Det strengeste av to opphav, så et nytt navn aldri skjuler at varen er animalsk. */
export function strictestAnimalOrigin(a: AnimalOrigin, b: AnimalOrigin): AnimalOrigin {
  return STRICTNESS.indexOf(a) >= STRICTNESS.indexOf(b) ? a : b;
}

/**
 * Gjelder dyrevelferd for ingrediensen? Ja når den er animalsk eller har ukjent innhold. Mangler
 * velferdsdata, er den et synlig hull («Ikke vurdert»), aldri plantebasert. En vare som bare varierer
 * (`varies`) regnes som varen vi ellers regner med, altså uten animalsk bidrag.
 */
export function isWelfareRelevant(ingredient: AnimalOriginInput): boolean {
  const origin = animalOriginOf(ingredient);
  return origin !== "none" && origin !== "varies";
}

export type RecipeDiet = "vegansk" | "vegetarisk";

export interface RecipeDietResult {
  /** Merket som er sikkert, eller utelatt når ingen merking er trygg. */
  diet?: RecipeDiet;
  /** Hva retten i tillegg er når de usikre varene er uten det animalske, på norsk bokmål. */
  condition?: string;
}

const listNb = new Intl.ListFormat("nb", { type: "conjunction" });

function dietCondition(diet: RecipeDiet, items: readonly AnimalOriginInput[], without: string) {
  const names = [...new Set(items.map((item) => item.canonicalName.toLocaleLowerCase("nb")))];
  const label = diet === "vegansk" ? "Vegansk" : "Vegetarisk";
  return `${label} hvis ${listNb.format(names)} er uten ${without}`;
}

/**
 * Kostmerket for en rett med disse ingrediensene. «Vegansk» krever at alle ingrediensene, også valgfrie,
 * er sikkert uten animalske råvarer. Er en vare usikker, sies forbeholdet i `condition`.
 */
export function recipeDietOf(ingredients: readonly AnimalOriginInput[]): RecipeDietResult {
  if (ingredients.length === 0) return {};
  const withOrigin = (origin: AnimalOrigin) =>
    ingredients.filter((ingredient) => animalOriginOf(ingredient) === origin);
  if (withOrigin("non_vegetarian").length > 0) return {};
  const varies = withOrigin("varies");
  const uncertain = withOrigin("uncertain");
  if (withOrigin("vegetarian").length > 0) {
    if (uncertain.length === 0) return { diet: "vegetarisk" };
    return { condition: dietCondition("vegetarisk", uncertain, "kjøtt og fisk") };
  }
  if (uncertain.length > 0) {
    return {
      condition: dietCondition("vegansk", [...varies, ...uncertain], "animalske ingredienser"),
    };
  }
  if (varies.length > 0) {
    return { diet: "vegetarisk", condition: dietCondition("vegansk", varies, "melk og egg") };
  }
  return { diet: "vegansk" };
}
