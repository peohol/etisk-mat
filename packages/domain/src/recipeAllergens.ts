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
  HOT_CHILI_SAUCE,
  hasUnknownContent,
  isKnownChiliSauce,
  isNamedPlantBased,
  matchesNameRule,
  type NameRule,
} from "./ingredientNameRules";

/**
 * Allergenene i en rett, med det vi vet holdt fra hverandre fra det vi ikke vet (issue #722): sikre
 * allergener, varer der innholdet varierer mellom merker, og varer med ukjent innhold. Ordet «kan
 * inneholde» brukes ikke, fordi det på matvarer betyr utilsiktede spor.
 */

interface VaryingRule {
  rule: NameRule;
  allergens: readonly Allergen[];
  /** Setningen som vises. Uten: «Noen typer … inneholder …». */
  text?: (name: string) => string;
  /** Gjelder ikke når oppskriften ber om fersk vare («nypresset», «saft av ½ lime»). */
  unlessFresh?: true;
  /** Animalske allergener teller også i varer som er kalt plantebaserte. */
  evenIfPlantBased?: true;
}

/** Varer der noen merker har et allergen som ingrediens, med de vanligste allergenene først. */
const VARYING_ALLERGENS: readonly VaryingRule[] = [
  // Talt av Kunnskap blant 123 loffvarer med ingrediensliste (#722).
  { rule: BREAD, allergens: ["melk", "soya", "egg", "sesam"] },
  // Brygges oftest med hvete; tamari er uten.
  {
    rule: { keywords: ["soyasaus", "teriyaki", "hoisin"] },
    allergens: ["gluten"],
    text: (name) => `De fleste typer ${name} inneholder hvete (gluten).`,
  },
  { rule: { keywords: ["hoisin"] }, allergens: ["sesam"] },
  { rule: { keywords: ["miso"] }, allergens: ["gluten"] },
  { rule: { keywords: ["sjømat"] }, allergens: ["skalldyr", "bløtdyr", "fisk", "egg"] },
  { rule: { keywords: ["middagsdeig"] }, allergens: ["gluten", "egg"], evenIfPlantBased: true },
  { rule: { keywords: ["majones", "remulade", "aioli", "tartarsaus"] }, allergens: ["sennep"] },
  {
    rule: { keywords: ["sitronsaft", "limesaft"] },
    allergens: ["sulfitt"],
    text: (name) =>
      `${name.charAt(0).toLocaleUpperCase("nb")}${name.slice(1)} på flaske kan være tilsatt sulfitt. Ferskpresset er uten.`,
    unlessFresh: true,
  },
  {
    rule: {
      keywords: ["cider", "hetvin", "hvitvin", "portvin", "rødvin", "sherry", "vermouth"],
      words: ["dessertvin", "musserende", "vin"],
      excludePrefixes: ["cidereddik", "eplecidereddik"],
    },
    allergens: ["sulfitt"],
    text: (name) => `De fleste typer ${name} inneholder sulfitt.`,
  },
  {
    rule: { keywords: ["rosiner", "tørket aprikos", "tørkede aprikos", "aprikos tørket"] },
    allergens: ["sulfitt"],
  },
  // Kunnskaps telling per strekkode (#722): 3 av 15 eplecidereddiker, 53 sterke sauser og 25 srirachaer.
  { rule: { keywords: ["cidereddik"] }, allergens: ["sulfitt"] },
  { rule: HOT_CHILI_SAUCE, allergens: ["sulfitt", "soya", "sennep", "gluten", "selleri"] },
  { rule: { keywords: ["sriracha"] }, allergens: ["sulfitt", "soya", "sennep"] },
  // Kotányi bruker hvetemel, Freia maisstivelse.
  { rule: { keywords: ["bakepulver"] }, allergens: ["gluten"] },
  { rule: { keywords: ["ketchup"] }, allergens: ["selleri"] },
  { rule: { keywords: ["wasabi"] }, allergens: ["sennep"] },
  { rule: { keywords: ["nøtteblanding"] }, allergens: ["peanøtter"] },
  {
    rule: { keywords: ["tortilla"], excludePrefixes: ["tortillachips", "maistortilla"] },
    allergens: ["gluten"],
  },
];

const ANIMAL_ALLERGENS: ReadonlySet<Allergen> = new Set([
  "melk",
  "egg",
  "fisk",
  "skalldyr",
  "bløtdyr",
]);

/** Allergenene en vare i kategorien fisk og skalldyr alltid har minst ett av. */
const SEAFOOD_ALLERGENS: ReadonlySet<Allergen> = new Set(["fisk", "skalldyr", "bløtdyr"]);

/**
 * Sikkert plantebasert, men ukjent hva: grønnsaksbuljong har ofte selleri, og plantebasert kjøtterstatning
 * ofte soya eller hvete.
 */
const UNKNOWN_PLANT_CONTENT: NameRule = {
  keywords: [
    "buljong",
    "falafel",
    "grønnsaksfond",
    "grønnsakskraft",
    "guacamole",
    "harissa",
    "karri",
    "kikertpålegg",
    "paprikapålegg",
    "sambal",
    "soppfond",
    "soppkraft",
    "tacosaus",
    "wakamesalat",
  ],
};
const UNTYPED_CHILI_SAUCE: NameRule = { keywords: ["chilisaus"] };
/** Plantebaserte varer som er kjent likevel: brød har egne tall, og olje og fett er rene. */
const PLAIN_PLANT_BASED: NameRule = { keywords: [...BREAD.keywords, "olje", "fett"] };

/** «Tacokrydder», «grillkrydder»: en blanding, i motsetning til «krydder» som eget ord. */
const SPICE_MIX = /[\p{L}]krydder$/u;

export interface VaryingAllergens {
  /** Varens navn slik det står i oppskriften, med liten forbokstav. */
  name: string;
  allergens: Allergen[];
  /** Setningen som vises på oppskriften. */
  text: string;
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
  /** Ber oppskriften om fersk vare på alle linjene (`isFreshNote`)? */
  fresh?: boolean;
}

/** Sier notatet på linja at varen er fersk, ikke på flaske? */
export function isFreshNote(note: string | undefined): boolean {
  return note !== undefined && /(^|[^\p{L}])(fersk|nypress|saft(en)? av )/iu.test(note);
}

const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];

const orList = new Intl.ListFormat("nb", { type: "disjunction" });

/** Forbeholdene for én vare. Det retten uansett inneholder (`certain`), trenger ikke et forbehold. */
function varyingIn(
  name: string,
  tokenLists: readonly (readonly string[])[],
  fresh: boolean,
  certain: readonly Allergen[],
): VaryingAllergens[] {
  const notes: VaryingAllergens[] = [];
  const some: Allergen[] = [];
  for (const { rule, allergens, text, unlessFresh, evenIfPlantBased } of VARYING_ALLERGENS) {
    if (unlessFresh && fresh) continue;
    const matching = tokenLists.filter((tokens) => matchesNameRule(rule, tokens));
    if (matching.length === 0) continue;
    const plantBased = !evenIfPlantBased && matching.every(isNamedPlantBased);
    const relevant = allergens.filter(
      (allergen) => !certain.includes(allergen) && !(plantBased && ANIMAL_ALLERGENS.has(allergen)),
    );
    if (relevant.length === 0) continue;
    if (text) notes.push({ name, allergens: relevant, text: `${text(name)} Sjekk pakken.` });
    else some.push(...relevant);
  }
  if (some.length === 0) return notes;
  const allergens = unique(some);
  const text = `Noen typer ${name} inneholder ${orList.format(allergens)}. Sjekk pakken.`;
  return [{ name, allergens, text }, ...notes];
}

function hasUnknownAllergens(tokens: readonly string[]): boolean {
  return (
    hasUnknownContent(tokens) ||
    matchesNameRule(UNKNOWN_PLANT_CONTENT, tokens) ||
    (matchesNameRule(UNTYPED_CHILI_SAUCE, tokens) && !isKnownChiliSauce(tokens)) ||
    (isNamedPlantBased(tokens) && !matchesNameRule(PLAIN_PLANT_BASED, tokens))
  );
}

/** Allergenene varen sikkert inneholder, også etter navnet og kategorien den ble importert med. */
function certainIn({ ingredient, imported, aliases }: RecipeAllergenItem): Allergen[] {
  if (ingredient === undefined) return [];
  const { canonicalName, category, allergens } = ingredient;
  return detectAllergensKeepingImported({ canonicalName, category, allergens, aliases }, imported);
}

/** Allergenene i en rett med disse ingrediensene. Ren og deterministisk. */
export function recipeAllergensOf(items: readonly RecipeAllergenItem[]): RecipeAllergens {
  const certain = mergeAllergens(items.map(certainIn));
  const varying = new Map<string, VaryingAllergens>();
  const unknown: string[] = [];
  for (const item of items) {
    const { name, ingredient, imported, fresh = false } = item;
    const shownName = (ingredient?.canonicalName ?? name).toLocaleLowerCase("nb");
    if (ingredient === undefined) {
      unknown.push(shownName);
      continue;
    }
    // En eksplisitt allergenvurdering er fasit: da er ingenting usikkert.
    if (ingredient.allergens !== undefined) continue;
    const names = [ingredient.canonicalName, ...(imported ? [imported.canonicalName] : [])];
    const tokenLists = names.map(contentTokens);
    // Et fiskeslag vi ikke kjenner på navnet, skal ikke slippe stille gjennom et allergenfilter.
    const isUnrecognizedSeafood =
      [ingredient, imported].some((source) => source?.category === "fisk_skalldyr") &&
      ![
        ...certainIn(item),
        ...varyingIn(shownName, tokenLists, fresh, []).flatMap(({ allergens }) => allergens),
      ].some((allergen) => SEAFOOD_ALLERGENS.has(allergen));
    if (
      isUnrecognizedSeafood ||
      tokenLists.some(hasUnknownAllergens) ||
      names.some((n) => tokenizeIngredientName(n).some((token) => SPICE_MIX.test(token))) ||
      animalOriginOf(ingredient) === "uncertain"
    ) {
      unknown.push(shownName);
    }
    for (const note of varyingIn(shownName, tokenLists, fresh, certain))
      varying.set(note.text, note);
  }
  return {
    certain,
    varying: [...varying.values()],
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

const andList = new Intl.ListFormat("nb", { type: "conjunction" });

/** Forbeholdene som vises sammen med de sikre allergenene, på norsk bokmål. */
export function allergenNotesNb({ varying, unknown }: RecipeAllergens): AllergenNote[] {
  const notes = varying.map(({ text }) => ({ label: "Varierer mellom merker", text }));
  if (unknown.length === 0) return notes;
  return [
    ...notes,
    {
      label: "Ukjent innhold",
      text: `Vi vet ikke hvilke allergener ${andList.format(unknown)} inneholder. Sjekk pakken.`,
    },
  ];
}
