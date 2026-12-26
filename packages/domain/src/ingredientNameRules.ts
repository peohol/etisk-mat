import { tokenizeIngredientName } from "./allergen";

/**
 * Hva et ingrediensnavn sier, og ikke sier, om innholdet i varen. Felles for kostmerkene
 * (`animalOriginOf`) og allergenforbeholdene (`recipeAllergensOf`), så usikkerheten står ett sted.
 * Internt i pakken; eksporteres ikke fra `index.ts`.
 */

export interface NameRule {
  /** Delstrenger i et navneord. Med mellomrom: ord som står etter hverandre. */
  readonly keywords: readonly string[];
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
export function contentTokens(name: string): string[] {
  return tokenizeIngredientName(name.replace(WITHOUT_CLAUSE, "$1")).filter(
    (token) => !NEGATING_SUFFIXES.some((suffix) => token.endsWith(suffix)),
  );
}

export function matchesNameRule(rule: NameRule, tokens: readonly string[]): boolean {
  const name = tokens
    .filter((token) => !rule.excludePrefixes?.some((prefix) => token.startsWith(prefix)))
    .join(" ");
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
