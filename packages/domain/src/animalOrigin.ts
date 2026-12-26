import { detectAllergens, tokenizeIngredientName } from "./allergen";
import {
  AnimalOrigin,
  isAnimalCategory,
  type Ingredient,
  type IngredientCategory,
} from "./ingredient";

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

interface NameRule {
  /** Delstrenger i et navneord. Med mellomrom: ord som står etter hverandre. */
  readonly keywords: readonly string[];
  /** Navneord som begynner med et av disse, er kjente falske treff. */
  readonly excludePrefixes?: readonly string[];
}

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

/**
 * Brød: varene vi regner med, er uten melk og egg, men en del merker har det (34 av 123 loffvarer med
 * ingrediensliste, talt av Kunnskap i #714). Pitabrød er kontrollert og er uten.
 */
const BREAD: NameRule = {
  keywords: [
    "loff",
    "brød",
    "bagel",
    "baguett",
    "ciabatta",
    "focaccia",
    "kavring",
    "krutong",
    "rundstykke",
  ],
  excludePrefixes: ["pitabrød"],
};

/** Sammensatte varer med ukjent innhold: de har ofte, men ikke alltid, noe animalsk i seg. */
const UNKNOWN_CONTENT: NameRule = {
  keywords: [
    "au lait",
    "barbecue",
    "barbeque",
    "barnemat",
    "bbq",
    "bechamel",
    "biscotti",
    "bolle",
    "brioche",
    "brownie",
    "brun saus",
    "buljong",
    "butterdeig",
    "børek",
    "cappuc",
    "coleslaw",
    "cookie",
    "cortado",
    "croissant",
    "crüsli",
    "currypasta",
    "cæsar",
    "dessert topping",
    "dressing",
    "fond",
    "frokostblanding",
    "fromasj",
    "gele",
    "gnocchi",
    "granola",
    "grytebasis",
    "grøt",
    "hvit saus",
    "kaffehvitt",
    "kake",
    "karamell",
    "karripasta",
    "kimchi",
    "kjeks",
    "kornblanding",
    "kraft",
    "krem",
    "kringle",
    "krydderblanding",
    "lakris",
    "latte",
    "lefse",
    "lussekatt",
    "macchiato",
    "makron",
    "mandelbunn",
    "margarin",
    "mazarin",
    "mocca",
    "mousse",
    "muffins",
    "musli",
    "müsli",
    "naan",
    "nicoise",
    "nougat",
    "nugatti",
    "nøttebunn",
    "pai",
    "panna cotta",
    "peppernøtt",
    "peppersaus",
    "pesto",
    "pizza",
    "ponzu",
    "potetmos",
    "potetsalat",
    "potetstappe",
    "pudding",
    "quiche",
    "ravioli",
    "scones",
    "sjokolade",
    "sjysaus",
    "skolebrød",
    "skumgodt",
    "smultring",
    "smågodt",
    "sommerrull",
    "stuing",
    "sukkerbrød",
    "sukkertøy",
    "suppe",
    "svele",
    "tebirkes",
    "tebriks",
    "terte",
    "tilskuddsblanding",
    "tortellini",
    "vaffel",
    "vafler",
    "vaniljeis",
    "vaniljesaus",
    "vannbakkels",
    "vegetar",
    "viltsaus",
    "vingummi",
    "vårrull",
    "waldorfsalat",
    "wienerbrød",
    "wonton",
  ],
  excludePrefixes: [
    "byggrynsgrøt",
    "fondant",
    "grønnsaksbuljong",
    "grønnsaksfond",
    "grønnsakskraft",
    "grøtris",
    "havregrøt",
    "kikertbolle",
    "kokoskrem",
    "kraftig",
    "lakrisrot",
    "maiskake",
    "maislefse",
    "makroni",
    "pizzabunn",
    "pizzasaus",
    "potetlefse",
    "rabarbragrøt",
    "riskake",
    "soppbuljong",
    "soppfond",
    "soppkraft",
    "vårrullark",
    "vårrulldeig",
  ],
};

/** Fersk pasta har ofte egg, tørr pasta er uten. Ordene kan stå i ulik rekkefølge i navnet. */
const FRESH = /^(fersk|ferske)$/u;
const PASTA =
  /(pasta|lasagne|lasagneplater?|spagh?etti|tagliatelle|fettuccine|linguine|pappardelle|penne|nudler)$/u;

function isFreshPasta(tokens: readonly string[]): boolean {
  return tokens.some((t) => FRESH.test(t)) && tokens.some((t) => PASTA.test(t));
}

/** «Vegansk majones», «plantebasert deig»: navnet sier selv at varen er uten animalske råvarer. */
const PLANT_BASED_PREFIXES = ["vegan", "vegetabilsk", "plante"] as const;
/** «kyllingkrydder» er krydder til kylling, og «eggfri» er uten egg. */
const NEGATING_SUFFIXES = ["krydder", "fri", "fritt", "frie"] as const;
/** «Nudler, uten egg»: det som står etter «uten» frem til neste komma, er ikke i varen. */
const WITHOUT_CLAUSE = /(^|[\s,(])uten\s[^,)]*/giu;

/** Navneordene som sier hva varen inneholder. */
function contentTokens(name: string): string[] {
  return tokenizeIngredientName(name.replace(WITHOUT_CLAUSE, "$1")).filter(
    (token) => !NEGATING_SUFFIXES.some((suffix) => token.endsWith(suffix)),
  );
}

function matches(rule: NameRule, tokens: readonly string[]): boolean {
  const name = tokens
    .filter((token) => !rule.excludePrefixes?.some((prefix) => token.startsWith(prefix)))
    .join(" ");
  return rule.keywords.some((keyword) => name.includes(keyword));
}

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
  if (tokens.some((token) => PLANT_BASED_PREFIXES.some((prefix) => token.startsWith(prefix)))) {
    return "none";
  }
  // En eksplisitt allergenvurdering overstyrer navnet, som i `detectAllergens`.
  const allergens = new Set(
    ingredient.allergens ?? detectAllergens({ canonicalName: tokens.join(" ") }),
  );
  if (NON_VEGETARIAN_ALLERGENS.some((a) => allergens.has(a)) || matches(MEAT_AND_FISH, tokens)) {
    return "non_vegetarian";
  }
  if (VEGETARIAN_ALLERGENS.some((a) => allergens.has(a)) || matches(HONEY, tokens)) {
    return "vegetarian";
  }
  if (matches(UNKNOWN_CONTENT, tokens) || isFreshPasta(tokens)) return "uncertain";
  return matches(BREAD, tokens) ? "varies" : "none";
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
