/**
 * Matching av et ingrediensnavn (norsk bokmål) mot en Matvaretabellen-matvare (ADR 0073/0153).
 *
 * REN logikk – ingen nettverk. Heuristikken foretrekker basis-/råvaren: eksakt navn, så basisnavnet
 * (delen før komma, f.eks. «Gulrot» i «Gulrot, norsk, rå»), så «rå», og straffer sammensatte/bearbeidede
 * navn (barnemat, kokt, saus, «… og …»). Kortere navn vinner ved likhet. Et substring-treff alene gir
 * IKKE auto-match (ellers ville «gulrot» matchet «Barnemat … gulrot og potet»). Usikre treff skal til
 * menneskelig review – mappingen (matvarekode → ingrediens) er kvalitetsgaten (jf. INGREDIENT_SELECTION).
 *
 * Token-laget (ADR 0153, Fase A-funn #2): i tillegg til navne-/basisnavn-tierne matches ord-tokens
 * ordrekkefølge-uavhengig, med
 *   - FORM-tokens («malt», «tørket», «frø», «pulver» …) som behandles som innbyrdes kompatible
 *     hylleformer: «koriander malt» treffer «Korianderfrø» og «Koriander, tørket», men IKKE
 *     «Koriander, rå» (form-konflikt).
 *   - sammensatt-ords-ekvivalens for ett-ords-spørringer: «cayennepepper» treffer «Pepper, cayenne, rød»
 *     (kjerne-tokens konkatenert, begge rekkefølger, med genitiv-s-toleranse).
 *   - en liten alias-tabell for norske stavevarianter («kajenne» → «cayenne»).
 *   - tørket-/hylleform-unntak i straffen: når basisnavnet er et eksakt treff og matvarens eneste
 *     bearbeidings-markør er en hylleform («Laurbærblad, tørket», «Erter, tørre»), straffes den ikke –
 *     for slike varer ER hylleformen basisvaren. En rå variant vinner fortsatt når den finnes
 *     (rå-bonusen består).
 */

/** Den delen av en API-matvare matchingen trenger. */
export interface MatchableFood {
  foodId: string;
  foodName: string;
  searchKeywords?: string[];
  /** Matvaregruppen («5.2»). Brukes til å kjenne igjen varer som selges tørre. */
  foodGroupId?: string;
}

export interface FoodMatchOptions {
  /** Tilstanden oppskriften ber om («frossen», «tørket», «hermetisk» …), fra oppskriftslinja. */
  condition?: string;
}

export interface FoodMatch {
  foodId: string;
  foodName: string;
  score: number;
}

import { foldDiacritics as fold } from "@etisk-mat/domain";

function normalize(value: string): string {
  return value.toLowerCase().normalize("NFC").trim();
}

// Diakritikk-folding (ADR 0086-oppfølging): ingrediens-id-er/slugger er ASCII («rodvinseddik» for
// «rødvinseddik»), så slug-utledede søkenavn må sammenlignes diakritikk-uavhengig mot de aksentuerte
// katalognavnene. Vi folder KUN i likhets-/prefiks-/substring-testene; «rå»/«norsk»-bonusene beholdes
// på de UFOLDEDE tokenene (ellers ville «rå»→«ra» mistet råvare-bonusen).

/**
 * Norske stavevarianter → katalogets skrivemåte (brukes på FOLDEDE verdier). Bevisst liten og
 * kuratert: kun varianter vi har sett bomme i praksis (Fase A-funn #2). Substring-erstatning slik
 * at også sammensetninger dekkes («kajennepepper» → «cayennepepper»).
 */
const FOLDED_ALIASES: readonly (readonly [string, string])[] = [
  ["kajenne", "cayenne"],
  // Katalogen skiller ikke mellom sennepstyper; «Sennep» er eneste vanlige sennep der.
  ["dijonsennep", "sennep"],
];

/** Folder diakritikk OG normaliserer kjente stavevarianter (kun til sammenligning, aldri visning). */
function foldAlias(value: string): string {
  let folded = fold(value);
  for (const [variant, canonical] of FOLDED_ALIASES) {
    folded = folded.replaceAll(variant, canonical);
  }
  return folded;
}

/** Bearbeidings-/sammensetnings-markører som gjør en matvare til et dårligere basisvare-treff. */
const PROCESSED_MARKERS =
  /(barnemat|baby|tilberedt|kokt|stekt|bakt|grillet|fryst|frossen|hermetis|soltørk|tørket|tørr\b|innlag|marinert|lake|avrent|konsentr|gratin|puré|pure\b|pulver|saus|gryte|suppe|paté|røkt|salt(et)?|panert| og )/;

/**
 * Hylleform-tokens (FOLDEDE): måter en vare selges/lagres på der formen fortsatt ER basisvaren
 * (krydder males/tørkes, belgfrukter tørkes). Innbyrdes kompatible i token-matchingen: en spørring
 * som ber om «malt» godtar «tørket»/«frø»-varianten. Bevisst ULIKT prep-ord som «hakket»/«revet»
 * (tilberedning av FERSK vare – de skal fortsatt matche råvaren) – de er ikke tokens i spørringen
 * etter parseIngredientName (kuttes ved komma), og behandles ikke her.
 */
const SHELF_FORM_TOKENS = new Set(["malt", "torket", "torr", "torre", "pulver", "fro", "knust"]);

/** Fersk-markører (FOLDEDE): står i motsetning til en etterspurt hylleform. */
const FRESH_TOKENS = new Set(["ra", "fersk", "frisk"]);

/**
 * Hylleform-markører som IKKE skal straffe et eksakt basisnavn-treff (UFOLDEDE ord-tokens fra
 * matvarenavnet): for varer som kun finnes tørket/malt («Laurbærblad, tørket», «Erter, tørre») er
 * hylleformen basisvaren. Rå-bonusen gjør at en rå variant fortsatt vinner der begge finnes.
 * «pulver» er BEVISST utelatt (pulver er en større transformasjon enn tørking/maling).
 */
const UNPENALIZED_SHELF_TOKENS = new Set(["tørket", "tørr", "tørre", "malt", "frø", "knust"]);

/** Ord-tokens i et matvarenavn (norsk-bevisst: æ/ø/å teller som bokstaver). */
function words(value: string): Set<string> {
  return new Set(value.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
}

/** Kompound-suffikser som skilles ut som hylleform når de avslutter et token («korianderfrø»). */
const COMPOUND_FORM_SUFFIXES = ["fro", "pulver"] as const;

interface TokenParts {
  /** Kjerne-tokens (FOLDEDE, alias-normaliserte), uten form-/fersk-tokens. */
  cores: string[];
  /** Hylleform-tokens (FOLDEDE) funnet som egne ord eller kompound-suffiks. */
  forms: string[];
  /** Har navnet en fersk-markør («rå»/«fersk»/«frisk»)? */
  fresh: boolean;
}

/**
 * Dekomponerer et navn i kjerne- og form-tokens (på FOLDEDE, alias-normaliserte tokens).
 * Kompound-suffiks skilles ut: «korianderfrø» → kjerne «koriander» + form «frø»;
 * «hvitløkspulver» → kjerne «hvitløk(s)» + form «pulver» (genitiv-s håndteres i tokenEquals).
 */
function decompose(value: string): TokenParts {
  const cores: string[] = [];
  const forms: string[] = [];
  let fresh = false;
  for (const raw of words(value)) {
    const token = foldAlias(raw);
    if (FRESH_TOKENS.has(token)) {
      fresh = true;
      continue;
    }
    if (SHELF_FORM_TOKENS.has(token)) {
      forms.push(token);
      continue;
    }
    const suffix = COMPOUND_FORM_SUFFIXES.find(
      (s) => token.endsWith(s) && token.length > s.length + 2,
    );
    if (suffix) {
      cores.push(token.slice(0, -suffix.length));
      forms.push(suffix);
      continue;
    }
    cores.push(token);
  }
  return { cores, forms, fresh };
}

/** Token-likhet med genitiv-s-toleranse («senneps» ↔ «sennep» i «sennepsfrø»). */
function tokenEquals(a: string, b: string): boolean {
  return a === b || a === `${b}s` || `${a}s` === b;
}

/** Mengde-likhet av kjerne-tokens (rekkefølge-uavhengig, s-toleranse; små mengder → grådig OK). */
function coresEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  const remaining = [...b];
  for (const token of a) {
    const index = remaining.findIndex((candidate) => tokenEquals(token, candidate));
    if (index === -1) return false;
    remaining.splice(index, 1);
  }
  return true;
}

/**
 * Ett-ords-spørring mot et flerords-katalognavn: matcher når spørringen er konkatenasjonen av to av
 * matvarens kjerne-tokens (begge rekkefølger, med/uten genitiv-s-fuge): «cayennepepper» ↔
 * «Pepper, cayenne, rød». Fanger norske sammensatte ord som katalogen skriver komma-delt.
 */
function compoundEqualsCores(query: string, cores: readonly string[]): boolean {
  for (const first of cores) {
    for (const second of cores) {
      if (first === second) continue;
      if (query === `${first}${second}` || query === `${first}s${second}`) return true;
    }
  }
  return false;
}

/** En konserveringstilstand: ordene oppskrifter og katalogen bruker om den (FOLDEDE). */
interface PreservedState {
  tokens: ReadonlySet<string>;
  /**
   * Endrer tilstanden næringsinnholdet vesentlig? Tørking og hermetisering gjør det, så da er en vare
   * uten tilstanden feil vare. En frossen råvare er omtrent som den ferske, så den kan stå i for den.
   */
  changesComposition: boolean;
}

const DRY: PreservedState = {
  tokens: new Set(["torket", "torkede", "torr", "torre", "tort"]),
  changesComposition: true,
};
const PRESERVED_STATES: readonly PreservedState[] = [
  DRY,
  {
    tokens: new Set(["frossen", "frosne", "frosset", "fryst", "fryste"]),
    changesComposition: false,
  },
  {
    tokens: new Set(["hermetisk", "hermetiske", "hermetisert", "hermetiserte"]),
    changesComposition: true,
  },
];

/** Matvaregruppen «Gryn, ris og pasta»: varene selges tørre, og «tørr» er derfor grunnformen. */
const DRY_STAPLE_FOOD_GROUP = "5.2";

const hasState = (tokens: ReadonlySet<string>, state: PreservedState): boolean =>
  [...tokens].some((token) => state.tokens.has(token));

const foldedWords = (value: string): Set<string> => new Set([...words(value)].map(foldAlias));

/**
 * Passer matvarens tilstand til det oppskriften ber om? Uten oppgitt tilstand er «tørr» grunnformen for
 * pasta, ris og gryn; da er bare varer merket som ferske feil («Havregryn» er tørr uten at det står).
 */
function stateFit(
  food: MatchableFood,
  condition: string | undefined,
): "match" | "wrong" | "neutral" {
  const foodTokens = foldedWords(normalize(food.foodName));
  const isDryStaple = food.foodGroupId === DRY_STAPLE_FOOD_GROUP;
  const conditionTokens = foldedWords(normalize(condition ?? ""));
  const requested =
    condition === undefined
      ? isDryStaple
        ? DRY
        : undefined
      : PRESERVED_STATES.find((state) => hasState(conditionTokens, state));
  if (requested === undefined) return "neutral";
  if (hasState(foodTokens, requested)) return "match";
  if (requested === DRY && isDryStaple) return foodTokens.has("fersk") ? "wrong" : "neutral";
  return requested.changesComposition ? "wrong" : "neutral";
}

/** Scorer én matvare mot et normalisert navn. 0 = ingen relevans. */
function scoreFood(food: MatchableFood, normalizedName: string, options: FoodMatchOptions): number {
  const foodName = normalize(food.foodName);
  const base = foodName.split(",")[0]?.trim() ?? foodName;
  const keywords = (food.searchKeywords ?? []).map(normalize);

  // Diakritikk-uavhengig sammenligning (slug-utledede ASCII-navn ↔ aksentuerte katalognavn).
  const foldedName = foldAlias(normalizedName);
  const foldedFoodName = foldAlias(foodName);
  const foldedBase = foldAlias(base);
  const foldedKeywords = keywords.map(foldAlias);

  const query = decompose(normalizedName);
  const foodParts = decompose(foodName);
  const queryWantsForm = query.forms.length > 0;
  // Token-lag: kjerne-tokens like (rekkefølge-uavhengig) → basisnavn-aktig treff.
  const tokenMatch = coresEqual(query.cores, foodParts.cores);
  // Form-kompatibelt token-treff: spørringen ber om en hylleform og matvaren HAR en (malt↔tørket↔frø).
  const formCompatible = queryWantsForm && tokenMatch && foodParts.forms.length > 0;
  // Sammensatt-ord: «cayennepepper» ↔ kjerne-tokens {pepper, cayenne}.
  const compoundMatch =
    query.cores.length === 1 && !queryWantsForm && compoundEqualsCores(foldedName, foodParts.cores);

  let score = 0;
  if (foldedFoodName === foldedName) score += 100;
  else if (foldedBase === foldedName) score += 80;
  else if (compoundMatch) score += 80;
  else if (formCompatible) score += 90;
  // Flere like ord i en annen rekkefølge («brunt sukker» ↔ «Sukker, brunt») er samme navn.
  else if (tokenMatch && query.cores.length > 1 && query.forms.length === foodParts.forms.length)
    score += 85;
  else if (tokenMatch) score += 72;
  else if (foldedBase.startsWith(`${foldedName} `)) score += 35;
  else if (foldedKeywords.includes(foldedName)) score += 30;
  else if (foldedFoodName.includes(foldedName)) score += 8;
  else return 0;

  // VIKTIG: token-sjekk, IKKE /\brå\b/ – «å» er ikke et \w-tegn, så ordgrense-regexen bommer på «rå».
  const tokens = words(foodName);
  // Rå-bonusen gjelder kun når spørringen IKKE ber om en hylleform («koriander malt» skal ikke løfte
  // «Koriander, rå»); en fersk vare er tvert imot en form-KONFLIKT da (straffes under).
  // Et sammensatt ord treffer løsere («eggnudler» ↔ «Nudler, uten egg»), så tilstanden løfter det ikke.
  const fit = compoundMatch ? "neutral" : stateFit(food, options.condition);
  if (tokens.has("rå") && !queryWantsForm && fit !== "wrong") score += 25; // foretrekk råvaren
  if (fit === "match") score += 25; // oppskriften ber om nettopp denne tilstanden
  if (fit === "wrong") score -= 25;
  // «Naturell» er katalogens ord for grunnvarianten («Pasta, naturell» mot fullkorn og glutenfri).
  if (fit === "match" && tokens.has("naturell")) score += 20;
  if (tokens.has("norsk")) score += 4; // norsk kontekst, lett vekt
  if (queryWantsForm && foodParts.fresh) score -= 22; // form-konflikt: bedt om malt/tørket, varen er rå

  // Ikke straff bearbeidings-markøren når SELVE søkeordet er en slik vare (chilisaus, bakepulver):
  // straffen finnes for å hindre at en RÅVARE-spørring matcher et bearbeidet produkt («gulrot» →
  // «gulrotsuppe»), ikke for å utelukke produktet når det er nettopp det man søker etter.
  // Unntak i tillegg (ADR 0153): form-kompatible token-treff («koriander malt» → «Koriander, tørket»)
  // og eksakte basisnavn-treff der matvarens ENESTE markør-tokens er hylleformer
  // («Laurbærblad, tørket») – der ER hylleformen basisvaren.
  const shelfOnlyBaseMatch =
    foldedBase === foldedName &&
    [...tokens].every(
      (token) => !PROCESSED_MARKERS.test(token) || UNPENALIZED_SHELF_TOKENS.has(token),
    );
  if (
    PROCESSED_MARKERS.test(foodName) &&
    !PROCESSED_MARKERS.test(normalizedName) &&
    !formCompatible &&
    fit !== "match" &&
    !shelfOnlyBaseMatch
  ) {
    score -= 22;
  }
  return score;
}

/** Rangerte kandidat-treff (synkende score), begrenset til `limit`. */
export function rankFoodMatches(
  foods: readonly MatchableFood[],
  name: string,
  limit = 5,
  options: FoodMatchOptions = {},
): FoodMatch[] {
  const normalizedName = normalize(name);
  if (normalizedName.length === 0) return [];
  return (
    foods
      .map((food) => ({
        foodId: food.foodId,
        foodName: food.foodName,
        score: scoreFood(food, normalizedName, options),
      }))
      .filter((match) => match.score > 0)
      // Synkende score; ved lik score vinner det korteste/enkleste navnet (tie-break).
      .sort((a, b) => b.score - a.score || a.foodName.length - b.foodName.length)
      .slice(0, limit)
  );
}

export interface AutoMatchResult {
  /** Beste treff, eller `null` når ingenting er relevant. */
  best: FoodMatch | null;
  /** Trygt nok til å auto-hente uten review? (tydelig basisvare-treff med margin) */
  confident: boolean;
  /** Topp-kandidatene (for review når `confident` er false). */
  candidates: FoodMatch[];
}

/** Opprinnelsesord i katalogen. De skiller samme vare etter hvor den er dyrket, ikke ulike varer. */
const ORIGIN_SEGMENTS = new Set(["norsk", "importert", "uspesifisert"]);

/** Matvarenavnet uten opprinnelse: «Spinat, norsk, rå» og «Spinat, rå» er samme vare. */
function nameWithoutOrigin(foodName: string): string {
  return normalize(foodName)
    .split(",")
    .map((segment) => segment.trim())
    .filter((segment) => !ORIGIN_SEGMENTS.has(segment))
    .join(", ");
}

/**
 * Avgjør om vi trygt kan auto-hente: topptreffet må være et tydelig basisvare-treff (score ≥ 80,
 * dvs. eksakt navn, basisnavn, sammensatt-ord eller form-kompatibelt token-treff) OG ha klar margin
 * (≥ 15) til nest beste. Ellers → review. Varianter som bare skiller seg på opprinnelse, regnes som
 * samme vare og gjør ikke treffet usikkert; da velges varianten som ikke forutsetter en opprinnelse
 * oppskriften ikke har oppgitt.
 */
export function bestAutoMatch(
  foods: readonly MatchableFood[],
  name: string,
  options: FoodMatchOptions = {},
): AutoMatchResult {
  const ranked = rankFoodMatches(foods, name, foods.length, options);
  const top = ranked[0];
  if (top === undefined) return { best: null, confident: false, candidates: [] };

  const topName = nameWithoutOrigin(top.foodName);
  const isSameFood = (match: FoodMatch) => nameWithoutOrigin(match.foodName) === topName;
  const assumesOrigin = (match: FoodMatch) => /\b(norsk|importert)\b/i.test(match.foodName);
  const best = ranked.find((match) => isSameFood(match) && !assumesOrigin(match)) ?? top;
  const second = ranked.find((match) => !isSameFood(match));
  const confident = top.score >= 80 && (second === undefined || top.score - second.score >= 15);
  return { best, confident, candidates: ranked.slice(0, 5) };
}
