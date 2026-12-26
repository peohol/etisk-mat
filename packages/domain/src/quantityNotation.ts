import { ML_PER_SS, ML_PER_TS, type CanonicalUnit } from "./units";

/**
 * Skrivemåter for mengder i kildetekst: enheter, brøker, tallord og intervaller. Alt som leser mengder
 * (kryssjekken i `quantityCrossCheck`, regelen om tapte kildemengder i `sourceQuantity`) bygger på denne
 * modulen, så en skrivemåte som oppdages, også kan leses når mengden skal rettes (ADR 0101, #609).
 */

/** Faktor fra en kjent kildeenhet til kanonisk enhet (g eller ml). `null` = ikke deterministisk. */
export const UNIT_TO_CANONICAL: Record<string, { factor: number; unit: CanonicalUnit }> = {
  // Masse → gram
  mg: { factor: 0.001, unit: "g" },
  g: { factor: 1, unit: "g" },
  gram: { factor: 1, unit: "g" },
  gr: { factor: 1, unit: "g" },
  hg: { factor: 100, unit: "g" },
  kg: { factor: 1000, unit: "g" },
  kilo: { factor: 1000, unit: "g" },
  kilogram: { factor: 1000, unit: "g" },
  // Volum → milliliter
  ml: { factor: 1, unit: "ml" },
  cl: { factor: 10, unit: "ml" },
  dl: { factor: 100, unit: "ml" },
  l: { factor: 1000, unit: "ml" },
  liter: { factor: 1000, unit: "ml" },
  litre: { factor: 1000, unit: "ml" },
  desiliter: { factor: 100, unit: "ml" },
  deciliter: { factor: 100, unit: "ml" },
  milliliter: { factor: 1, unit: "ml" },
  // Skjeer: norsk konvensjon (samme som visningsenhetene ts/ss)
  ts: { factor: ML_PER_TS, unit: "ml" },
  tsp: { factor: ML_PER_TS, unit: "ml" },
  ss: { factor: ML_PER_SS, unit: "ml" },
  spsk: { factor: ML_PER_SS, unit: "ml" },
  msk: { factor: ML_PER_SS, unit: "ml" },
  tbs: { factor: ML_PER_SS, unit: "ml" },
  tbsp: { factor: ML_PER_SS, unit: "ml" },
  teaspoon: { factor: ML_PER_TS, unit: "ml" },
  tablespoon: { factor: ML_PER_SS, unit: "ml" },
  teskje: { factor: ML_PER_TS, unit: "ml" },
  teskjeer: { factor: ML_PER_TS, unit: "ml" },
  spiseskje: { factor: ML_PER_SS, unit: "ml" },
  spiseskjeer: { factor: ML_PER_SS, unit: "ml" },
};

/**
 * Kildemål uten én entydig omregning («cup» er 236,6 ml i USA, 240 ml på amerikanske etiketter og
 * 250 ml i Australia). De brukes derfor ALDRI i kryssjekken, som krever eksakt samsvar, men de er nok
 * til å se at en mengde er oppgitt, og til å kjenne igjen en riktig omregnet mengde
 * (`quantityFoundInText`, toleranse {@link IMPRECISE_UNIT_TOLERANCE} rundt hver av verdiene).
 */
export const IMPRECISE_SOURCE_UNITS: readonly {
  words: readonly string[];
  factors: readonly number[];
  unit: CanonicalUnit;
}[] = [
  {
    words: ["cup", "cups", "c", "kopp", "kopper"],
    factors: [236.588, 240, 250],
    unit: "ml",
  },
  {
    words: ["fl oz", "fl. oz", "fl. oz.", "fluid ounce", "fluid ounces"],
    factors: [29.574, 28.413],
    unit: "ml",
  },
  { words: ["oz", "ounce", "ounces", "unse", "unser"], factors: [28.35], unit: "g" },
  { words: ["lb", "lbs", "pound", "pounds"], factors: [453.592], unit: "g" },
  { words: ["pund"], factors: [453.592, 500], unit: "g" },
  { words: ["pint", "pints", "pt"], factors: [473.176, 568.261], unit: "ml" },
  { words: ["quart", "quarts", "qt"], factors: [946.353, 1136.523], unit: "ml" },
  { words: ["gallon", "gallons", "gal"], factors: [3785.412, 4546.09], unit: "ml" },
];
export const IMPRECISE_UNIT_TOLERANCE = 0.03;

/** Alle ord som måler masse eller volum i en kildelinje (entydige og tvetydige mål). */
export const MEASURE_UNIT_WORDS: readonly string[] = [
  ...Object.keys(UNIT_TO_CANONICAL),
  ...Object.keys(UNIT_TO_CANONICAL)
    .filter((word) => /(?:gram|liter|litre|spoon|tsp|tbsp|tbs)$/.test(word))
    .map((word) => `${word}s`),
  ...IMPRECISE_SOURCE_UNITS.flatMap((entry) => entry.words),
];

/** Unicode-brøker vi tolker deterministisk. */
export const UNICODE_FRACTIONS: Record<string, number> = {
  "½": 0.5,
  "⅓": 1 / 3,
  "⅔": 2 / 3,
  "¼": 0.25,
  "¾": 0.75,
  "⅛": 0.125,
  "⅜": 0.375,
  "⅝": 0.625,
  "⅞": 0.875,
  "⅕": 0.2,
  "⅖": 0.4,
  "⅗": 0.6,
  "⅘": 0.8,
  "⅙": 1 / 6,
  "⅚": 5 / 6,
};
/** Unicode-brøkene som tegnklasse-innhold, så alle regex-er i domenelaget kjenner de samme. */
export const FRACTION_CHARS = Object.keys(UNICODE_FRACTIONS).join("");

const alternatives = (words: readonly string[]): string =>
  [...words]
    .sort((a, b) => b.length - a.length)
    .map((word) => word.replace(/\./g, "\\.").replace(/ /g, "\\s*"))
    .join("|");

/** Ett tall, også brøk («1/2», «1 ½») og desimal. */
const SINGLE = `(?:\\d+(?:[.,]\\d+)?(?:\\s*/\\s*\\d+|\\s+\\d+\\s*/\\s*\\d+|\\s?[${FRACTION_CHARS}])?|[${FRACTION_CHARS}])`;
/** Bindeleddet i et intervall: «2–3», «2 til 3», «2 to 3», «2 or 3». */
const RANGE_LINK = "(?:[-–—]|(?:to|til|or|eller)(?!\\p{L}))";
/** Et tall eller et intervall, ikke midt i et ord eller et annet tall. */
export const NUMBER = `(?<![\\p{L}\\d.,/])${SINGLE}(?:\\s*${RANGE_LINK}\\s*${SINGLE})?`;

/** Mål for masse og volum, og beholdere/deler som telles («en boks», «a bunch of»). */
export const UNIT = `(?:${alternatives([
  ...MEASURE_UNIT_WORDS,
  ...["stick", "sticks", "glass", "glasses"],
  ...["can", "cans", "tin", "tins", "jar", "jars", "bunch", "bunches", "head", "heads"],
  ...["package", "packages", "packet", "packets", "pack", "packs", "loaf", "loaves"],
  ...["clove", "cloves", "slice", "slices", "stalk", "stalks", "sprig", "sprigs"],
  ...["boks", "bokser", "pakke", "pakker", "pose", "poser", "beger", "bunt", "bunter"],
  ...["fedd", "skive", "skiver", "stilk", "stilker", "kvist", "kvister", "hode", "hoder", "stk"],
])})(?![\\p{L}])`;
/** Størrelsesord mellom tallet og målet («1 heaped tbsp», «en liten boks»). */
const SIZE = `(?:${alternatives([
  ...["level", "heaped", "heaping", "scant", "generous", "large", "small", "whole", "full"],
  ...["stor", "store", "stort", "små", "liten", "lite", "hel", "helt", "hele"],
  ...["strøken", "strøkne", "toppet", "toppede"],
])})\\s+`;

/** Mål uten målbar størrelse: «1 pinch» og «en klype» er en smaksangivelse, ikke en tapt mengde. */
export const VAGUE_UNIT = `(?:${alternatives([
  ...["pinch", "pinches", "dash", "dashes", "handful", "handfuls", "splash", "splashes"],
  ...["drizzle", "sprinkle", "sprinkling", "smidgen", "touch", "knob", "drop", "drops"],
  ...["klype", "klyper", "neve", "never", "håndfull", "dæsj", "skvett", "skvetter"],
  ...["knivsodd", "klatt", "dråpe", "dråper", "dryss"],
])})(?![\\p{L}])`;

const COUNT_WORDS: Record<string, number> = {
  ...{ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 },
  ...{ eleven: 11, twelve: 12, fifteen: 15, twenty: 20 },
  ...{ én: 1, ett: 1, to: 2, tre: 3, fire: 4, fem: 5, seks: 6, sju: 7, syv: 7, åtte: 8, ni: 9 },
  ...{ ti: 10, elleve: 11, tolv: 12, femten: 15, tjue: 20 },
};
/** Brøkord og nevneren. De som bare er en mengde sammen med et tall («to tredeler»), står for seg. */
const FRACTION_WORDS: Record<string, number> = {
  ...{ half: 2, halv: 2, halvt: 2, quarter: 4, kvart: 4 },
};
const COUNTED_FRACTION_WORDS: Record<string, number> = {
  ...{ third: 3, thirds: 3, quarters: 4, fourth: 4, fourths: 4 },
  ...{ tredel: 3, tredeler: 3, tredjedel: 3, tredjedeler: 3, firedel: 4, firedeler: 4 },
  ...{ fjerdedel: 4, fjerdedeler: 4 },
};
/** «a» og «en» er bare et tall når et mål eller en brøk følger («a cup», «en halv»). */
export const ARTICLE = "(?:an?|en|et|ei)";

const COUNT_WORD = `(?:${alternatives(Object.keys(COUNT_WORDS))})`;
const FRACTION_WORD = `(?:${alternatives(Object.keys({ ...FRACTION_WORDS, ...COUNTED_FRACTION_WORDS }))})`;
/** «half a cup», «a quarter of a cup»: artikkelen etter brøken hører til tallet. */
const FRACTION_TAIL = `(?!\\p{L})(?:\\s+of(?=\\s+${ARTICLE}\\s))?(?:\\s+${ARTICLE}(?=\\s))?`;

const SPELLED_NUMBER = new RegExp(
  "(?<![\\p{L}\\d-]|\\d[.,/])(?:" +
    [
      `(?:(?<dozens>1/2|½|\\d+|${COUNT_WORD}|half(?:\\s+an?)?|${ARTICLE}(?:\\s+(?:half|halvt?))?)\\s+)?(?<dozen>dozen|dusin)`,
      `(?<whole>\\d+|${COUNT_WORD}|${ARTICLE})\\s+(?:and|og)\\s+(?:(?<addedCount>${COUNT_WORD}|${ARTICLE})[\\s-]+)?(?<added>${FRACTION_WORD})${FRACTION_TAIL}`,
      `(?:(?<parts>${COUNT_WORD}|${ARTICLE})[\\s-]+)?(?<part>${FRACTION_WORD})(?!\\s+and\\s)${FRACTION_TAIL}`,
      "(?<oneAndHalf>halvannen|halvannet)",
      `(?<count>${COUNT_WORD})`,
      `(?<article>${ARTICLE})`,
    ].join("|") +
    ")(?!\\p{L})",
  "giu",
);

/** Mengden står først, eller etter skilletegn, bindestrek eller et ord som innleder en mengde. */
export const COUNT_POSITION =
  "(?:^|[,;:(]|\\s[–—-]\\s|(?<!\\p{L})(?:of|from|about|approx\\.?|approximately|av|fra|ca\\.?|cirka|omtrent|plus|pluss)\\s)\\s*(?:(?:ca\\.?|about|approx\\.?|omtrent|~|≈)\\s*)?";
const AT_COUNT_POSITION = new RegExp(`${COUNT_POSITION}$`, "iu");
/** «to» og «fire» er også engelske ord («Oil, to coat»), så de teller på færre steder. */
const AMBIGUOUS_COUNT = /^(?:to|fire)$/i;
const AT_NORWEGIAN_COUNT_POSITION = /(?:^|(?<!\p{L})(?:av|fra|ca\.?|cirka|omtrent|pluss)\s)\s*$/iu;
const ENGLISH_CONTINUATION =
  /^[\s-]+(?:taste|serve|garnish|finish|decorate|make|coat|drizzle|sprinkle|top|dust|brush|fry|grease|cook|season|dress|assemble|thicken|glaze|accompany|cover|fill|roll|spread|add|line|store|the|your|slice|can|pack|stick|bunch|jar|roasted|grilled|cider)(?!\p{L})/iu;
const UNIT_AHEAD = new RegExp(`^[\\s-]*\\(?\\s*(?:${SIZE})?${UNIT}`, "iu");
const AFTER_RANGE_LINK = new RegExp(
  `(?:\\d|[${FRACTION_CHARS}]|(?<!\\p{L})(?:${COUNT_WORD}|${ARTICLE}))\\s*${RANGE_LINK}\\s*$`,
  "iu",
);
const RANGE_AHEAD = new RegExp(`^\\s+(?:to|til|or|eller)\\s+(?:\\d|${COUNT_WORD}(?=\\s))`, "iu");

/** Står tallordet der det angir en mengde («to egg», «saft av en halv sitron», «a cup»)? */
function countsAsNumber(
  word: string,
  { isArticle, isFraction }: { isArticle: boolean; isFraction: boolean },
  before: string,
  after: string,
): boolean {
  const ambiguous = AMBIGUOUS_COUNT.test(word);
  if (ambiguous && ENGLISH_CONTINUATION.test(after)) return false;
  if (UNIT_AHEAD.test(after)) return true;
  if (!(isFraction ? /^\s+\S/u : /^\s|^$|^[,;)]/u).test(after)) return false;
  if (isArticle && !RANGE_AHEAD.test(after)) return false;
  if (!isArticle && AFTER_RANGE_LINK.test(before)) return true;
  const position = ambiguous ? AT_NORWEGIAN_COUNT_POSITION : AT_COUNT_POSITION;
  return position.test(before);
}

const countValue = (word: string | undefined): number =>
  word === undefined ? 1 : /^\d/.test(word) ? Number(word) : (COUNT_WORDS[word.toLowerCase()] ?? 1);

/** Tallordet skrevet med sifre («one and a half» → «1 1/2»), eller `null` når det ikke er et tall. */
function spelledNumberInDigits(groups: Record<string, string | undefined>): string | null {
  const { dozens, dozen, whole, addedCount, added, parts, part, oneAndHalf, count, article } =
    groups;
  if (dozen !== undefined)
    return String(12 * (/hal[fv]|½|1\/2/i.test(dozens ?? "") ? 0.5 : countValue(dozens)));
  if (oneAndHalf !== undefined) return "1 1/2";
  const fractionWord = (added ?? part)?.toLowerCase();
  if (fractionWord !== undefined) {
    const denominator = FRACTION_WORDS[fractionWord] ?? COUNTED_FRACTION_WORDS[fractionWord];
    const countWord = added !== undefined ? addedCount : parts;
    const numerator = countValue(countWord);
    const needsCount = countWord === undefined && !(fractionWord in FRACTION_WORDS);
    if (denominator === undefined || needsCount) return null;
    // «two half chickens»: antallet er to, og «half» beskriver varen.
    if (numerator >= denominator) return `${numerator} ${fractionWord}`;
    return `${whole === undefined ? "" : `${countValue(whole)} `}${numerator}/${denominator}`;
  }
  return count !== undefined || article !== undefined ? String(countValue(count)) : null;
}

const PROPER_FRACTION = `(\\d+)/(\\d+)|[${FRACTION_CHARS}]`;
/** «1-1/2» og «1 and ½» er blandede tall. Et intervall kan ikke gå nedover fra 1 til ½. */
const JOINED_MIXED_NUMBER = new RegExp(
  `(?<![\\p{L}\\d.,/])([1-9]\\d*)(?:-|\\s+(?:and|og|&)\\s+)(${PROPER_FRACTION})`,
  "giu",
);
const FRACTION_OF_A = new RegExp(`(\\d/\\d+|[${FRACTION_CHARS}])\\s+(?:of\\s+)?an?\\s+`, "giu");
/** «a cup and a half of milk» → «a and a half cup of milk». */
const HALF_AFTER_UNIT = new RegExp(
  `(?<![\\p{L}\\d.,/-])(\\d+|${COUNT_WORD}|${ARTICLE})\\s+(${UNIT})\\s+((?:and|og)\\s+(?:${ARTICLE}\\s+)?${FRACTION_WORD})(?=\\s+(?:of|av)\\s|\\s*(?:$|[,;)]))`,
  "giu",
);
const NUMBER_BEFORE_UNIT = new RegExp(`(${SINGLE})[\\s-]*(?:${SIZE})?(?=${UNIT})`, "giu");

/**
 * Skriver mengdene i en kildelinje på én form: tallord som sifre («to egg» → «2 egg», «half a cup» →
 * «1/2 cup», «a dozen» → «12»), blandede tall som «1 1/2», og tallet rett foran målet («8-oz» → «8 oz»).
 * Tallord skrives bare om der de angir en mengde, ikke i «to taste» og «fire roasted». En artikkel rett
 * foran varen («en løk», «a lemon») skrives ikke om: den kan like gjerne stå i «en god olivenolje».
 */
export function normalizeQuantityText(text: string): string {
  const withPlainFractions = text
    .replace(/(\d)\s*[/⁄]\s*(?=\d)/gu, "$1/")
    .replace(FRACTION_OF_A, "$1 ")
    .replace(HALF_AFTER_UNIT, "$1 $3 $2");
  return withPlainFractions
    .replace(SPELLED_NUMBER, (match: string, ...args: unknown[]) => {
      const groups = args.at(-1) as Record<string, string | undefined>;
      const offset = args.at(-3) as number;
      const digits = spelledNumberInDigits(groups);
      if (digits === null) return match;
      const after = withPlainFractions.slice(offset + match.length);
      const accepted =
        /^[\d½]/.test(match) ||
        countsAsNumber(
          match,
          {
            isArticle: groups.article !== undefined,
            isFraction: (groups.added ?? groups.part) !== undefined,
          },
          withPlainFractions.slice(0, offset),
          after,
        );
      return accepted ? digits : match;
    })
    .replace(
      JOINED_MIXED_NUMBER,
      (match: string, whole: string, fraction: string, top?: string, bottom?: string) =>
        top !== undefined && Number(top) >= Number(bottom) ? match : `${whole} ${fraction}`,
    )
    .replace(NUMBER_BEFORE_UNIT, "$1 ");
}

const QUANTITY_RANGE_SOURCE = `(?<!\\d|\\d[.,/])(?:${SINGLE}\\s*${RANGE_LINK}\\s*${SINGLE}|${SINGLE}\\s*(?<unit>\\p{L}+)\\s*${RANGE_LINK}\\s*${SINGLE}\\s*\\k<unit>)`;
const QUANTITY_RANGE = new RegExp(QUANTITY_RANGE_SOURCE, "iu");
const QUANTITY_RANGES = new RegExp(QUANTITY_RANGE_SOURCE, "giu");

/**
 * Inneholder teksten et mengdeintervall («1–2 ss», «1 til 2», «2 or 3 cups», «to eller tre egg»)? Da er
 * en eksakt mengde et valg innenfor intervallet, ikke noe som står i kilden (prinsipp 9, ADR 0101/0181).
 * Ren funksjon.
 */
export function containsQuantityRange(text: string): boolean {
  return QUANTITY_RANGE.test(normalizeQuantityText(text));
}

/** Fjerner intervallene, så ingen av endepunktene kan leses som en eksakt mengde. */
export function withoutQuantityRanges(text: string): string {
  return text.replace(QUANTITY_RANGES, "…");
}
