import { z } from "zod";
import type { IngredientCategory } from "./ingredient";

/**
 * De 14 allergenene som etter matinformasjonsforordningen (EU nr. 1169/2011, vedlegg II) alltid skal
 * merkes. Referanse: Mattilsynet, «De 14 allergenene»
 * (https://www.mattilsynet.no/mat-og-drikke/merking-av-mat/slik-skal-allergenene-merkes/de-14-allergenene).
 *
 * Vi bruker dem til å (a) markere hvilke allergener en ingrediens inneholder, og (b) la brukeren
 * filtrere bort retter med valgte allergener. Markeringen utledes DETERMINISTISK fra ingrediensens
 * navn/kategori (se `detectAllergens`) – aldri av en LLM (CLAUDE.md §9) – slik at både EKSISTERENDE og
 * FREMTIDIGE ingredienser klassifiseres likt i det øyeblikket de finnes i appen.
 */
export const Allergen = z.enum([
  "gluten",
  "skalldyr",
  "egg",
  "fisk",
  "peanøtter",
  "soya",
  "melk",
  "nøtter",
  "selleri",
  "sennep",
  "sesam",
  "sulfitt",
  "lupin",
  "bløtdyr",
]);
export type Allergen = z.infer<typeof Allergen>;

/** Visningsrekkefølge = enum-rekkefølgen (Mattilsynets liste). */
export const ALLERGEN_ORDER: readonly Allergen[] = Allergen.options;

/** Norsk bokmål-etiketter for allergenene (slik Mattilsynet omtaler dem). */
export const ALLERGEN_LABELS_NB: Record<Allergen, string> = {
  gluten: "Glutenholdig korn",
  skalldyr: "Skalldyr",
  egg: "Egg",
  fisk: "Fisk",
  peanøtter: "Peanøtter",
  soya: "Soya",
  melk: "Melk (inkl. laktose)",
  nøtter: "Nøtter",
  selleri: "Selleri",
  sennep: "Sennep",
  sesam: "Sesamfrø",
  sulfitt: "Svoveldioksid og sulfitt",
  lupin: "Lupin",
  bløtdyr: "Bløtdyr",
};

/** Kort, brukervennlig forklaring per allergen (typiske matvarer det finnes i). Norsk bokmål. */
export const ALLERGEN_DESCRIPTIONS_NB: Record<Allergen, string> = {
  gluten: "Hvete, rug, bygg, havre, spelt og produkter av disse (brød, pasta, mel).",
  skalldyr: "Reker, krabbe, hummer, kreps og scampi.",
  egg: "Egg og produkter med egg, for eksempel majones.",
  fisk: "All fisk, samt fiskesaus, fiskekraft og kaviar.",
  peanøtter: "Peanøtter (jordnøtter) og peanøttsmør.",
  soya: "Soyabønner, tofu, edamame, miso, tempeh og soyasaus.",
  melk: "Melk og melkeprodukter: ost, smør, fløte, yoghurt, rømme (inkl. laktose).",
  nøtter: "Mandler, hasselnøtter, valnøtter, cashew, pekan, paranøtter, pistasj og makadamia.",
  selleri: "Selleri, sellerirot og selleristang.",
  sennep: "Sennep og sennepsfrø.",
  sesam: "Sesamfrø, tahini og hummus.",
  sulfitt: "Svoveldioksid og sulfitt (ofte i tørket frukt, vin, vineddik og sitronsaft på flaske).",
  lupin: "Lupin og lupinmel.",
  bløtdyr: "Blåskjell, østers, kamskjell, snegler, blekksprut og akkar.",
};

/**
 * Deterministisk regelsett per allergen, basert på de viktigste ingrediensene Mattilsynet lister.
 *
 * - `keywords`: matches som delstreng i hvert navne-/synonym-token (etter lowercasing). Velg ord som
 *   peker entydig på allergenet, og la sammensetninger («hvetemel», «kjernemelk») fanges av delstrengen.
 * - `words`: som `keywords`, men hele ordet må være likt («øl» er for kort til å letes etter inni andre).
 * - `excludePrefixes`: token som BEGYNNER med ett av disse hoppes over for allergenet – for å unngå
 *   kjente falske treff (f.eks. «kokosmelk»/«havredrikk» er ikke melk; «mandelpotet» er ikke nøtt).
 * - `excludeWords`: ord som tas ut av tokenet før nøkkelordene prøves, fordi de inneholder et av dem
 *   («pålegg» har «egg» i seg). Resten av navnet teller fortsatt, og kategorisignalet røres ikke.
 * - `categories`: ingredienskategorier som i seg selv impliserer allergenet (robust for f.eks. meieri).
 * - `freeNames`: navn som er fri for allergenet når HELE navnet består av kjente ord («Ingefær, malt»). Ett ukjent ord
 *   er nok til at reglene over gjelder som før, så en ny eller sammensatt vare aldri mister et allergen.
 */
interface AllergenRule {
  keywords: readonly string[];
  words?: readonly string[];
  excludePrefixes?: readonly string[];
  excludeWords?: readonly string[];
  categories?: readonly IngredientCategory[];
  freeNames?: readonly FreeName[];
}

interface FreeName {
  /** Selve varen. Minst ett av ordene må stå i navnet. */
  foods: readonly string[];
  /** Ord som beskriver varen uten å tilføre noe. */
  descriptions: readonly string[];
}

/** Ris med sorten i ordet. «Puffris» står ikke her, fordi den ofte er smaksatt med byggmalt. */
const PLAIN_RICE: FreeName = {
  foods: [
    "arborioris",
    "basmatiris",
    "fullkornris",
    "fullkornsris",
    "grøtris",
    "jasminris",
    "klebris",
    "kortkornris",
    "langkornris",
    "middagsris",
    "naturris",
    "paellaris",
    "risottoris",
    "rundkornris",
    "sushiris",
    "villris",
  ],
  descriptions: [
    "brun",
    "ferdigkokt",
    "fullkorn",
    "hvit",
    "kokt",
    "langkornet",
    "parboiled",
    "polert",
    "ris",
    "rundkornet",
    "rød",
    "svart",
    "tørr",
    "ukokt",
    "upolert",
    "økologisk",
  ],
};

/** «Malt» betyr kvernet når navnet ellers bare er et krydder, og ikke malt av bygg. */
const GROUND_SPICE: FreeName = {
  foods: [
    "allehånde",
    "anis",
    "bukkehornkløver",
    "cayennepepper",
    "chili",
    "einebær",
    "fennikel",
    "fennikelfrø",
    "gurkemeie",
    "hvitpepper",
    "ingefær",
    "kanel",
    "kardemomme",
    "karri",
    "karve",
    "koriander",
    "korianderfrø",
    "laurbær",
    "muskat",
    "muskatblomme",
    "muskatnøtt",
    "nellik",
    "paprika",
    "pepper",
    "safran",
    "sennepsfrø",
    "spidskommen",
    "spisskummen",
    "stjerneanis",
    "sumak",
  ],
  descriptions: [
    "finmalt",
    "fin",
    "grov",
    "grovmalt",
    "grønn",
    "hvit",
    "malt",
    "nymalt",
    "rød",
    "svart",
    "tørket",
    "økologisk",
  ],
};

export const ALLERGEN_REGISTRY: Record<Allergen, AllergenRule> = {
  gluten: {
    keywords: [
      "hvete",
      "rug",
      "bygg",
      "havre",
      "spelt",
      "dinkel",
      "durum",
      "semulegryn",
      "couscous",
      "bulgur",
      "malt",
      "seitan",
      "gluten",
      // Vanlige hvetebaserte produkter som ikke har et korn-ord i navnet:
      "loff",
      "brød",
      "challah",
      "lasagne",
      "griljermel",
      "filodeig",
      "eggnudel",
      "eggnudler",
      "lefse",
      "løkring",
      "panko",
      "saltstenger",
      "udon",
    ],
    words: ["øl", "gulløl", "lettøl", "pils", "sterkøl", "vørterøl"],
    // Kornkategorien impliserer gluten, MED unntak for naturlig glutenfrie korn under (ris, mais,
    // bokhvete, quinoa, hirse, polenta) – som «bokhvete» (har «hvete» i navnet, men er glutenfri).
    categories: ["korn"],
    excludePrefixes: [
      "bygging",
      "rugde",
      "glutenfri",
      "glutenfritt",
      "ris",
      "mais",
      "maizena",
      "quinoa",
      "bokhvete",
      "hirse",
      "polenta",
      "popcorn",
      "sago",
      "tapioka",
    ],
    freeNames: [PLAIN_RICE, GROUND_SPICE],
  },
  skalldyr: {
    keywords: ["reke", "krabbe", "hummer", "kreps", "languster", "scampi", "krill", "skalldyr"],
  },
  egg: {
    keywords: [
      "egg",
      "majones",
      "aioli",
      "remulade",
      "tartarsaus",
      "bearnaise",
      "bernaise",
      "hollandaise",
      "marengs",
      // Flettet brød som tradisjonelt bakes med egg.
      "challah",
    ],
    categories: ["egg"],
    excludeWords: ["pålegg", "eggplante"],
  },
  fisk: {
    keywords: [
      "fisk",
      "laks",
      "torsk",
      "makrell",
      "sild",
      "tunfisk",
      "ansjos",
      "sei",
      "hyse",
      "kolje",
      "ørret",
      "sardin",
      "kaviar",
      "surimi",
      // Worcestersaus og dashi lages av ansjos og tørket fisk.
      "worcester",
      "dashi",
      "bonito",
      "rogn",
      // Fiskeslag uten «fisk» i navnet. Matvaretabellens fiskegrupper (4.1) er sjekkliste i testen.
      "abbor",
      "barramundi",
      "blålange",
      "brasme",
      "breiflabb",
      "brisling",
      "brosme",
      "dorade",
      "flyndre",
      "gjedde",
      "havål",
      "horngjel",
      "hvitting",
      "håbrann",
      "håkjerring",
      "kveite",
      "lomre",
      "lysing",
      "pangasius",
      "pigghå",
      "piggvar",
      "pollock",
      "rødspette",
      "røye",
      "sjøtunge",
      "steinbit",
      "størje",
      "tilapia",
    ],
    words: ["harr", "karpe", "lange", "lyr", "sik", "skate", "uer", "åbor", "ål"],
    excludePrefixes: ["seitan"],
    excludeWords: ["kviteseid", "rognebær"],
  },
  peanøtter: {
    keywords: ["peanøtt", "jordnøtt"],
  },
  soya: {
    keywords: [
      "soya",
      "soja",
      "tofu",
      "edamame",
      "miso",
      "tempeh",
      "tamari",
      "teriyaki",
      "hoisin",
      "nutella",
      // Varen vi regner med, er laget av soyabønner (#722).
      "middagsdeig",
    ],
    excludeWords: ["tamarind"],
  },
  melk: {
    keywords: [
      "melk",
      "fløte",
      "smør",
      "ost",
      "yoghurt",
      "rømme",
      "myse",
      "kasein",
      "laktose",
      "kefir",
      "nutella",
      "kvarg",
      "skyr",
      // Meierivarer uten et melkeord i navnet (kategorien fanger dem bare når varen er alene).
      "cheddar",
      "mozzarella",
      "parmesan",
      "feta",
      "ricotta",
      "mascarpone",
      "halloumi",
      "brie",
      "camembert",
      "paneer",
      "labneh",
      // Iskrem uten et melkeord. «Is» alene kan være isbiter, og «saftis» er uten melk.
      "bæris",
      "iskrem",
      "sjokoladeis",
      "softis",
      "vaniljeis",
      "fraiche",
      "tzatziki",
      "ghee",
      "cheese",
      "bremykt",
      "brelett",
    ],
    categories: ["meieri"],
    excludePrefixes: [
      "kokosmelk",
      "soyamelk",
      "havremelk",
      "mandelmelk",
      "rismelk",
      "cashewmelk",
      "havredrikk",
      "plantemelk",
      "kokosfløte",
      "plantefløte",
      "most",
      "eplemost",
      "druemost",
      "solbærmost",
      "smørbukk",
      "smørbønne",
      "soyafløte",
      "havrefløte",
      "soyayoghurt",
      "havreyoghurt",
      "kokosyoghurt",
    ],
    // «Ost» og «smør» inni andre ord, og pålegg av nøtter og kakao.
    excludeWords: [
      "frokost",
      "toast",
      // Bare plantepostei: lever-, bacon- og kyllingpostei har melk hos flere merker (#714).
      "sesampostei",
      "grønnsakspostei",
      "bønnepostei",
      "linsepostei",
      "peanøttsmør",
      "mandelsmør",
      "cashewsmør",
      "nøttesmør",
      "kakaosmør",
      "sesamsmør",
      "eplesmør",
    ],
  },
  nøtter: {
    keywords: [
      "nøtt",
      "mandel",
      // Norsk flertall «mandler»/«mandlene» mister «e»-en, så «mandel» som delstreng bommer.
      "mandl",
      "cashew",
      "pekan",
      "pistasj",
      "makadamia",
      "marsipan",
      "nutella",
      "macadamia",
    ],
    excludePrefixes: ["mandelpotet"],
    // Disse er ikke blant nøttene i allergenlista (peanøtter er et eget allergen).
    excludeWords: [
      "peanøtt",
      "jordnøtt",
      "kokosnøtt",
      "muskatnøtt",
      "tigernøtt",
      "peppernøtt",
      "butternøtt",
    ],
  },
  selleri: {
    keywords: ["selleri"],
  },
  sennep: {
    keywords: ["sennep", "dijon"],
  },
  sesam: {
    keywords: ["sesam", "tahini", "hummus"],
    words: ["halva"],
  },
  sulfitt: {
    // Kunnskap fant sulfitt i varene bak prisene våre eller i vanlige merker (#722).
    keywords: [
      "sulfitt",
      "svoveldioksid",
      "balsamico",
      "vineddik",
      "vinseddik",
      "sherryeddik",
      "dijon",
    ],
  },
  lupin: {
    keywords: ["lupin"],
  },
  bløtdyr: {
    keywords: [
      "blåskjell",
      "østers",
      "kamskjell",
      "snegle",
      "blekksprut",
      "akkar",
      "calamari",
      "musling",
    ],
    excludeWords: ["østerssopp"],
  },
};

/** Inndata til allergen-deteksjon. Et minimalt utsnitt av en ingrediens. */
export interface AllergenDetectionInput {
  canonicalName: string;
  category?: IngredientCategory;
  /** Synonymer/alternative navn (gir bedre treff). */
  aliases?: readonly string[];
  /**
   * Eksplisitt, kvalitetssikret fasit. Når satt (også tom liste = «ingen allergener») OVERSTYRER den
   * den automatiske deteksjonen. Brukes når en ingrediens er manuelt vurdert.
   */
  allergens?: readonly Allergen[];
}

/** Deler en streng i navne-token (norske bokstaver + tall). Aksenter fjernes («crème» → «creme»). */
export function tokenizeIngredientName(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^\p{ASCII}æøåäöü]/gu, (char) => char.normalize("NFD").replace(/\p{M}/gu, ""))
    .split(/[^0-9a-zæøåäöü]+/i)
    .filter(Boolean);
}

/** Består hele navnet av varen og ord som beskriver den? */
const isFreeName = (tokens: readonly string[], { foods, descriptions }: FreeName): boolean =>
  tokens.some((token) => foods.includes(token)) &&
  tokens.every((token) => foods.includes(token) || descriptions.includes(token));

/**
 * Avgjør DETERMINISTISK hvilke av de 14 allergenene en ingrediens inneholder, ut fra navn/synonymer
 * og kategori. Dette er koblingen mellom Mattilsynets allergenliste og appens ingredienser – og
 * mekanismen som gjør at en NY ingrediens klassifiseres umiddelbart. Eksplisitt `allergens` vinner.
 */
export function detectAllergens(input: AllergenDetectionInput): Allergen[] {
  if (input.allergens !== undefined) {
    return ALLERGEN_ORDER.filter((allergen) => input.allergens!.includes(allergen));
  }
  const names = [input.canonicalName, ...(input.aliases ?? [])].map(tokenizeIngredientName);
  const found = new Set<Allergen>();
  for (const allergen of ALLERGEN_ORDER) {
    const rule = ALLERGEN_REGISTRY[allergen];
    const isFree = (name: readonly string[]): boolean =>
      rule.freeNames?.some((freeName) => isFreeName(name, freeName)) ?? false;
    // Et synonym kan fortsatt gi allergenet selv om navnet er fritt for det.
    const tokens = names.filter((name) => !isFree(name)).flat();
    const isExcludedToken = (token: string): boolean =>
      rule.excludePrefixes?.some((prefix) => token.startsWith(prefix)) ?? false;
    // En negativ-token (f.eks. «kokosmelk», «bokhvete», «rismel») hopper over nøkkelord-treff OG
    // overstyrer kategorisignalet – så «kokosmelk» aldri blir melk og «rismel»/«bokhvete» aldri gluten.
    const anyExcludedToken = names.flat().some(isExcludedToken);
    const categoryHit =
      !!input.category &&
      (rule.categories?.includes(input.category) ?? false) &&
      !anyExcludedToken &&
      !isFree(names[0]!);
    const keywordHit = tokens.some((token) => {
      if (isExcludedToken(token)) return false;
      if (rule.words?.includes(token)) return true;
      const rest = (rule.excludeWords ?? []).reduce((t, word) => t.replaceAll(word, " "), token);
      return rule.keywords.some((keyword) => rest.includes(keyword));
    });
    if (categoryHit || keywordHit) found.add(allergen);
  }
  return ALLERGEN_ORDER.filter((allergen) => found.has(allergen));
}

/**
 * Allergenene til en ingrediens redaktøren kan ha gitt nytt navn eller ny kategori. Det importerte navnet
 * og kategorien teller alltid med, så en redaktørendring aldri skjuler et allergen (filodeig flyttet fra
 * korn til tørrvarer har fortsatt gluten).
 */
export function detectAllergensKeepingImported(
  shown: AllergenDetectionInput,
  imported: Pick<AllergenDetectionInput, "canonicalName" | "category"> | undefined,
): Allergen[] {
  if (imported === undefined) return detectAllergens(shown);
  return mergeAllergens([detectAllergens(shown), detectAllergens({ ...shown, ...imported })]);
}

/** Slår sammen flere allergenlister til én, i kanonisk rekkefølge og uten duplikater. */
export function mergeAllergens(lists: readonly (readonly Allergen[])[]): Allergen[] {
  const set = new Set<Allergen>();
  for (const list of lists) for (const allergen of list) set.add(allergen);
  return ALLERGEN_ORDER.filter((allergen) => set.has(allergen));
}
