import { z } from "zod";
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
 * alene (kildedyr, fiskens strenge modell). Av en sammensatt vare som majones teller bare den animalske
 * delen av kaloriene, fordi resten er olje (#756).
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

/**
 * Oster der produktforskriften krever løpe fra dyremage (#880): kalv i Parmigiano Reggiano, Grana Padano og
 * Gorgonzola, lam i Pecorino Romano. Løpen endrer bare kostmerket: osten er fortsatt
 * melk når dyrevelferden regnes. Andre oster varierer mellom produsentene og står ikke her.
 */
const ANIMAL_RENNET: NameRule = {
  keywords: ["parmesan", "parmigiano", "grana padano", "pecorino romano", "gorgonzola"],
};

const HONEY: NameRule = { keywords: ["honning"], excludePrefixes: ["honningmelon"] };

/** Varer utenfor de animalske kategoriene som bare er animalske, så hele varen teller i dyrevelferden. */
const WHOLLY_ANIMAL: NameRule = {
  keywords: [
    ...HONEY.keywords,
    "gelatin",
    "smult",
    "talg",
    "spekk",
    "andefett",
    "gåsefett",
    "margbein",
    "kraft",
    "tran",
    "fiskesaus",
  ],
  excludePrefixes: ["honningsennep"],
};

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
 * velferdsdata, er den et synlig hull (#756), aldri plantebasert. En vare som bare varierer
 * (`varies`) regnes som varen vi ellers regner med, altså uten animalsk bidrag.
 */
export function isWelfareRelevant(ingredient: AnimalOriginInput): boolean {
  const origin = animalOriginOf(ingredient);
  return origin !== "none" && origin !== "varies";
}

/**
 * Er varen satt sammen av noe animalsk og noe annet, som brød med egg? Da skal bare den animalske delen telle
 * i dyrevelferden (#756), og leseren må få vite det når delen er ukjent (#928).
 */
export function isPartlyAnimal(ingredient: AnimalOriginInput): boolean {
  return (
    !isAnimalCategory(ingredient.category) &&
    isWelfareRelevant(ingredient) &&
    !matchesNameRule(WHOLLY_ANIMAL, contentTokens(ingredient.canonicalName))
  );
}

export const RecipeDiet = z.enum(["vegetarisk", "vegansk"]);
export type RecipeDiet = z.infer<typeof RecipeDiet>;

/** Passer en rett med dette kostmerket for den som vil ha `wanted`? Vegansk mat er også vegetarisk. */
export const dietSatisfies = (diet: RecipeDiet | null, wanted: RecipeDiet): boolean =>
  diet === wanted || diet === "vegansk";

export interface RecipeDietResult {
  /** Merket som er sikkert, eller utelatt når ingen merking er trygg. */
  diet?: RecipeDiet;
  /** Hva retten i tillegg er når de usikre varene er uten det animalske, på norsk bokmål. */
  condition?: string;
}

const listNb = new Intl.ListFormat("nb", { type: "conjunction" });

/** Varer som må være uten noe bestemt for at merket skal stemme. */
interface DietReservation {
  items: readonly AnimalOriginInput[];
  without: string;
}

function dietCondition(diet: RecipeDiet, ...reservations: readonly DietReservation[]): string {
  const label = diet === "vegansk" ? "Vegansk" : "Vegetarisk";
  const clauses = reservations
    .filter(({ items }) => items.length > 0)
    .map(({ items, without }) => {
      const names = [...new Set(items.map((item) => item.canonicalName.toLocaleLowerCase("nb")))];
      return `${listNb.format(names)} er uten ${without}`;
    });
  return `${label} hvis ${clauses.join(", og ")}`;
}

const hasAnimalRennet = ({ canonicalName }: AnimalOriginInput): boolean =>
  matchesNameRule(ANIMAL_RENNET, contentTokens(canonicalName));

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
  const vegetarian = withOrigin("vegetarian");
  if (vegetarian.length > 0) {
    const rennet = vegetarian.filter(hasAnimalRennet);
    if (uncertain.length === 0 && rennet.length === 0) return { diet: "vegetarisk" };
    return {
      condition: dietCondition(
        "vegetarisk",
        { items: uncertain, without: "kjøtt og fisk" },
        { items: rennet, without: "animalsk løpe" },
      ),
    };
  }
  if (uncertain.length > 0) {
    return {
      condition: dietCondition("vegansk", {
        items: [...varies, ...uncertain],
        without: "animalske ingredienser",
      }),
    };
  }
  if (varies.length > 0) {
    return {
      diet: "vegetarisk",
      condition: dietCondition("vegansk", { items: varies, without: "melk og egg" }),
    };
  }
  return { diet: "vegansk" };
}
