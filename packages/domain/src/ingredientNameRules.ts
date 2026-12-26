import { tokenizeIngredientName } from "./allergen";
import type { IngredientCategory } from "./ingredient";

/**
 * Hva et ingrediensnavn sier, og ikke sier, om innholdet i varen. Felles for kostmerkene
 * (`animalOriginOf`) og allergenforbeholdene (`recipeAllergensOf`), så usikkerheten står ett sted.
 * Internt i pakken; eksporteres ikke fra `index.ts`.
 */

export interface NameRule {
  /** Delstrenger i et navneord. Med mellomrom: ord som står etter hverandre. */
  readonly keywords: readonly string[];
  /** Hele navneord, for ord som er for korte til å letes etter inni andre. */
  readonly words?: readonly string[];
  /** Navneord som begynner med et av disse, er kjente falske treff. */
  readonly excludePrefixes?: readonly string[];
}

/**
 * Brød: varene vi regner med, er uten melk og egg, men en del merker har det (34 av 123 loffvarer med
 * ingrediensliste, talt av Kunnskap i #714). Pitabrød er kontrollert og er uten.
 */
export const BREAD: NameRule = {
  keywords: [
    "loff",
    "brød",
    "bagel",
    "baguett",
    "ciabatta",
    "focaccia",
    "griljermel",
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
    "kremfløte",
    "kremost",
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

/**
 * Chilisaus der navnet sier hvilken type det er. Talt av Kunnskap (#722): ingen av 78 sterke eller 25 søte
 * sauser har noe animalsk. «Chilisaus» alene er ukjent, for noen har fisk.
 */
export const HOT_CHILI_SAUCE: NameRule = { keywords: ["sterk chilisaus", "hot sauce"] };
export const SWEET_CHILI_SAUCE: NameRule = {
  keywords: ["søt chilisaus", "chilisaus søt", "sweet chilisaus"],
};
export function isKnownChiliSauce(tokens: readonly string[]): boolean {
  return [HOT_CHILI_SAUCE, SWEET_CHILI_SAUCE].some((rule) => matchesNameRule(rule, tokens));
}

/** Fersk pasta har ofte egg, tørr pasta er uten. Ordene kan stå i ulik rekkefølge i navnet. */
const FRESH = /^(fersk|ferske)$/u;
const PASTA =
  /(pasta|lasagne|lasagneplater?|spagh?etti|tagliatelle|fettuccine|linguine|pappardelle|penne|nudler)$/u;

function isFreshPasta(tokens: readonly string[]): boolean {
  return tokens.some((t) => FRESH.test(t)) && tokens.some((t) => PASTA.test(t));
}

/** Kategorier der sammensatte varer havner. Et ukjent navn her sier ikke hva varen inneholder. */
const OPEN_CATEGORIES: ReadonlySet<IngredientCategory> = new Set([
  "annet",
  "sauser_smakstilsetninger",
]);

/**
 * Planteråvarer og enkle plantevarer som er kjent på navnet. En kjent vare får ikke noe forbehold, så legg
 * også inn allergenene når du legger til et navn: i `allergen.ts`, eller i `recipeAllergens.ts` når de
 * varierer eller er ukjente.
 */
const KNOWN_PLANTS: NameRule = {
  keywords: [
    "agar",
    "agave",
    "agurk",
    "ajvar",
    "ananas",
    "appelsin",
    "aprikos",
    "artisjokk",
    "asparges",
    "aubergine",
    "avokado",
    "bakepulver",
    "bambusskudd",
    "banan",
    "basilikum",
    "brokkoli",
    "bær",
    "bønne",
    "chia",
    "chili",
    "cider",
    "daddel",
    "dadler",
    "druejuice",
    "eddik",
    "ekstrakt",
    "eple",
    "erte",
    "espresso",
    "falafel",
    "fersken",
    "fennikel",
    "fiken",
    "filodeig",
    "frukt",
    "frø",
    "gjær",
    "glukose",
    "granateple",
    "gresskar",
    "grønnsak",
    "guacamole",
    "guava",
    "gulrot",
    "gurkemeie",
    "harissa",
    "havre",
    "hjortetakk",
    "hoisin",
    "hummus",
    "hvete",
    "hvitløk",
    "hvitvin",
    "ingefær",
    "juice",
    "kaffe",
    "kakao",
    "kanel",
    "kapers",
    "kardemomme",
    "karri",
    "kastanje",
    "ketchup",
    "kikert",
    "kiwi",
    "kjerner",
    "kokos",
    "kompott",
    "konjakk",
    "koriander",
    "kål",
    "limonade",
    "linse",
    "løk",
    "mais",
    "maizena",
    "mandel",
    "mandl",
    "mango",
    "marmelade",
    "marsipan",
    "melis",
    "melon",
    "mirin",
    "miso",
    "mynte",
    "natron",
    "nektar",
    "nori",
    "nøtt",
    "oliven",
    "olje",
    "oregano",
    "papaya",
    "paprika",
    "pasjonsfrukt",
    "pastinakk",
    "pektin",
    "pepperkorn",
    "persille",
    "pico de gallo",
    "plomme",
    "pommes",
    "popcorn",
    "portvin",
    "potet",
    "psyllium",
    "quinoa",
    "rabarbra",
    "rispapir",
    "rosiner",
    "rødbete",
    "rødvin",
    "saft",
    "saltstenger",
    "salsa",
    "sambal",
    "seitan",
    "sellerirot",
    "sennep",
    "sesam",
    "sherry",
    "sirup",
    "sitron",
    "sjampinjong",
    "sopp",
    "soya",
    "spinat",
    "squash",
    "sriracha",
    "stivelse",
    "sukker",
    "svisker",
    "syltetøy",
    "søtpotet",
    "tabasco",
    "tahini",
    "tamari",
    "tamarind",
    "tempeh",
    "teriyaki",
    "timian",
    "tofu",
    "tomat",
    "tortilla",
    "vaniljeekstrakt",
    "vaniljepulver",
    "vaniljestang",
    "vaniljesukker",
    "vermouth",
    "wakame",
    "wasabi",
    "wokblanding",
  ],
  words: [
    "bordsalt",
    "brennevin",
    "brus",
    "cola",
    "dessertvin",
    "druer",
    "ert",
    "ferskvann",
    "gulløl",
    "havsalt",
    "hetvin",
    "iste",
    "lettøl",
    "lime",
    "limesaft",
    "mineralsalt",
    "mineralvann",
    "pepper",
    "pils",
    "pære",
    "ris",
    "rom",
    "sake",
    "salt",
    "sterkøl",
    "tang",
    "te",
    "urtesalt",
    "vann",
    "vin",
    "vørterøl",
    "øl",
  ],
  // «Hjerte» har «erte» i seg.
  excludePrefixes: ["hjerte"],
};
/** En sammensatt vare er bare kjent når hele ordet er det: «potetsalat» sier mer enn «potet». */
const COMPOSITE_SUFFIXES = [
  "blanding",
  "burger",
  "deig",
  "dipp",
  "farse",
  "fyll",
  "grateng",
  "gratin",
  "gryte",
  "miks",
  "mix",
  "pai",
  "pålegg",
  "rulle",
  "røre",
  "salat",
  "saus",
  "stuing",
] as const;
const KNOWN_COMPOSITES: ReadonlySet<string> = new Set([
  "agurksalat",
  "bærblanding",
  "cashewnøttpålegg",
  "cashewpålegg",
  "filodeig",
  "fruktblanding",
  "grønnsaksblanding",
  "hoisinsaus",
  "kikertpålegg",
  "lapskausblanding",
  "mandelpålegg",
  "nøtteblanding",
  "nøttepålegg",
  "paprikafyll",
  "paprikapålegg",
  "smoothieblanding",
  "soyasaus",
  "sriracha",
  "tabascosaus",
  "tacosaus",
  "teriyakisaus",
  "wakamesalat",
  "wokblanding",
]);

/**
 * Er varen ukjent for navnereglene? Bare i de åpne kategoriene: en grønnsak eller et krydder er kjent av
 * kategorien. En ny vare er dermed ukjent til navnet er lagt til her, eller noen gir den riktig kategori.
 */
export function isUnrecognizedName(
  category: IngredientCategory,
  tokens: readonly string[],
): boolean {
  if (!OPEN_CATEGORIES.has(category) || tokens.length === 0 || isKnownChiliSauce(tokens))
    return false;
  const composites = tokens.filter((token) =>
    COMPOSITE_SUFFIXES.some((suffix) => token.endsWith(suffix)),
  );
  if (composites.length > 0) return composites.some((token) => !KNOWN_COMPOSITES.has(token));
  return !matchesNameRule(KNOWN_PLANTS, tokens);
}

/** «Vegansk majones», «plantebasert deig»: navnet sier selv at varen er uten animalske råvarer. */
const PLANT_BASED_PREFIXES = ["vegan", "vegetabilsk", "plante"] as const;
/** «kyllingkrydder» er krydder til kylling, og «eggfri» er uten egg. */
const NEGATING_SUFFIXES = ["krydder", "fri", "fritt", "frie"] as const;
/** «Nudler, uten egg»: det som står etter «uten» frem til neste komma, er ikke i varen. */
const WITHOUT_CLAUSE = /(^|[\s,(])uten\s[^,)]*/giu;

/** Navneordene som sier hva varen inneholder. */
export function contentTokens(name: string): string[] {
  return tokenizeIngredientName(name.replace(WITHOUT_CLAUSE, "$1")).filter(
    (token) => !NEGATING_SUFFIXES.some((suffix) => token.endsWith(suffix)),
  );
}

export function matchesNameRule(rule: NameRule, tokens: readonly string[]): boolean {
  const included = tokens.filter(
    (token) => !rule.excludePrefixes?.some((prefix) => token.startsWith(prefix)),
  );
  if (included.some((token) => rule.words?.includes(token))) return true;
  const name = included.join(" ");
  return rule.keywords.some((keyword) => name.includes(keyword));
}

/** Sier navnet selv at varen er uten animalske råvarer? */
export function isNamedPlantBased(tokens: readonly string[]): boolean {
  return tokens.some((token) => PLANT_BASED_PREFIXES.some((prefix) => token.startsWith(prefix)));
}

/** Er varen sammensatt, uten at navnet sier hva den inneholder? */
export function hasUnknownContent(tokens: readonly string[]): boolean {
  return matchesNameRule(UNKNOWN_CONTENT, tokens) || isFreshPasta(tokens);
}
