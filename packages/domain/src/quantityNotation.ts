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
/** Brøkene man har skjeer til, eller deler en vare i. */
const PRACTICAL_FRACTIONS = ["⅛", "¼", "⅓", "½", "⅔", "¾"].map(
  (char) => [char, UNICODE_FRACTIONS[char]!] as const,
);
/** 0,33 og 0,13 er avrundet fra ⅓ og ⅛. */
const FRACTION_TOLERANCE = 0.01;

/** Mengden som brøk når den er en: 0,5 er «½» og 1,25 er «1¼». Ellers `undefined`, også for hele tall. */
export function fractionText(quantity: number): string | undefined {
  const whole = Math.floor(quantity);
  const [char] =
    PRACTICAL_FRACTIONS.find(
      ([, value]) => Math.abs(quantity - whole - value) < FRACTION_TOLERANCE,
    ) ?? [];
  return char && `${whole || ""}${char}`;
}

/** Unicode-brøkene som tegnklasse-innhold, så alle regex-er i domenelaget kjenner de samme. */
export const FRACTION_CHARS = Object.keys(UNICODE_FRACTIONS).join("");

/** Slår opp enhetsordet; faller tilbake til entallsformen (engelsk flertall, f.eks. «grams»). */
export function lookupUnit(word: string): { factor: number; unit: CanonicalUnit } | undefined {
  const lower = word.toLowerCase();
  if (UNIT_TO_CANONICAL[lower]) return UNIT_TO_CANONICAL[lower];
  if (lower.endsWith("s")) return UNIT_TO_CANONICAL[lower.slice(0, -1)];
  return undefined;
}

/** Verdien av en unicode-brøk, eller `undefined` for et annet tegn. */
export function unicodeFraction(char: string | undefined): number | undefined {
  return char === undefined ? undefined : UNICODE_FRACTIONS[char];
}

const BARE_FRACTION = new RegExp(`^([${FRACTION_CHARS}])`);
const MIXED_FRACTION = new RegExp(`^\\s*([${FRACTION_CHARS}])`);

/**
 * Leser et ledende tall fra starten av teksten: heltall, desimal (komma eller punktum),
 * unicode-brøk (½), ascii-brøk (1/2) eller blandet tall (1 ½ / 1 1/2). Returnerer tallet og resten
 * av strengen, eller `null` når teksten ikke starter med et utvetydig tall. Intervaller (2-3, 2–3,
 * «2 til 3») gir bevisst `null` – vi gjetter ikke.
 */
export function readLeadingNumber(text: string): { value: number; rest: string } | null {
  const trimmed = text.trimStart();

  // Bare en unicode-brøk («½ dl»).
  const bareUnicode = BARE_FRACTION.exec(trimmed);
  if (bareUnicode) {
    const fraction = unicodeFraction(bareUnicode[1]);
    if (fraction === undefined) return null;
    return { value: fraction, rest: trimmed.slice(bareUnicode[0].length) };
  }

  const numMatch = /^(\d+)(?:[.,](\d+))?/.exec(trimmed);
  if (numMatch === null || numMatch[1] === undefined) return null;
  const hasDecimal = numMatch[2] !== undefined;
  // Tvetydig gruppert tusenskille: «1,000» / «1.000» kan være engelsk tusenskille (1000) ELLER et
  // desimaltall (1). Et separatorledd på NØYAKTIG tre siffer er nettopp dette tvetydige tilfellet –
  // vi gjetter ikke, men hopper over linja (konservativ gate, ADR 0101), så en korrekt
  // standardisering til 1000 ikke feilaktig stoppes.
  if (numMatch[2] !== undefined && numMatch[2].length === 3) return null;
  const value = hasDecimal ? Number(`${numMatch[1]}.${numMatch[2]}`) : Number(numMatch[1]);
  const after = trimmed.slice(numMatch[0].length);

  // Brøker er bare meningsfulle på et rent heltall (ikke på «1,5»).
  if (!hasDecimal) {
    // Ren ascii-brøk «1/2» (slash rett etter tallet, ingen mellomrom) → teller/nevner.
    const pureFraction = /^\/\s*(\d+)/.exec(after);
    if (pureFraction) {
      const denominator = Number(pureFraction[1]);
      if (denominator === 0) return null;
      return { value: value / denominator, rest: after.slice(pureFraction[0].length) };
    }
    // Blandet ascii-brøk «1 1/2» (mellomrom, så teller/nevner).
    const mixedFraction = /^\s+(\d+)\s*\/\s*(\d+)/.exec(after);
    if (mixedFraction) {
      const denominator = Number(mixedFraction[2]);
      if (denominator === 0) return null;
      return {
        value: value + Number(mixedFraction[1]) / denominator,
        rest: after.slice(mixedFraction[0].length),
      };
    }
    // Blandet unicode-brøk «1 ½» / «1½».
    const mixedUnicode = MIXED_FRACTION.exec(after);
    const mixed = mixedUnicode ? unicodeFraction(mixedUnicode[1]) : undefined;
    if (mixedUnicode && mixed !== undefined) {
      return { value: value + mixed, rest: after.slice(mixedUnicode[0].length) };
    }
  }

  // Intervall (2-3 / 2–3 / «2 til 3»): utvetydig nok til å hoppe over.
  if (/^\s*(?:[-–—]|til\b)\s*\d/.test(after)) return null;

  return { value, rest: after };
}

export const alternatives = (words: readonly string[]): string =>
  [...words]
    .sort((a, b) => b.length - a.length)
    .map((word) => word.replace(/\./g, "\\.").replace(/ /g, "\\s*"))
    .join("|");

/** Ett tall, også brøk («1/2», «1 ½») og desimal. */
export const SINGLE = `(?:\\d+(?:[.,]\\d+)?(?:\\s*/\\s*\\d+|\\s+\\d+\\s*/\\s*\\d+|\\s?[${FRACTION_CHARS}])?|[${FRACTION_CHARS}])`;
/** Bindeleddet i et intervall: «2–3», «2 til 3», «2 to 3», «2 or 3». */
export const RANGE_LINK = "(?:[-–—]|(?:to|til|or|eller)(?!\\p{L}))";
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
const SIZE_WORD = `(?:${alternatives([
  ...["level", "heaped", "heaping", "scant", "generous", "large", "small", "whole", "full"],
  ...["stor", "store", "stort", "små", "liten", "lite", "hel", "helt", "hele"],
  ...["strøken", "strøkne", "toppet", "toppede"],
])})`;
/** Størrelsesord mellom tallet og målet («1 heaped tbsp», «en liten boks»). */
export const SIZE = `${SIZE_WORD}\\s+`;

/** Pakninger der et intervall sier hva pakningen inneholder («1 can (14–16 oz)»). */
export const PACKAGE_UNIT = `(?:${alternatives([
  ...["can", "tin", "jar", "package", "packet", "pack", "glass"],
  ...["boks", "pakke", "pose", "beger"],
])})(?![\\p{L}])`;
/** Lengdemål er en størrelse («2–3 inch piece»), ikke en mengde. */
export const DIMENSION_UNIT = `(?:cm|mm|inch|inches|in\\.|tommer?|["”″])(?![\\p{L}])`;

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
/** Tallet et tallord står for («four», «fire»), eller `undefined`. */
export function countWordValue(word: string): number | undefined {
  const lower = word.toLowerCase();
  return Object.hasOwn(COUNT_WORDS, lower) ? COUNT_WORDS[lower] : undefined;
}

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

export const COUNT_WORD = `(?:${alternatives(Object.keys(COUNT_WORDS))})`;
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
/** «1 (heaping) tbsp» er det samme som «1 heaping tbsp». */
const SIZE_IN_PARENTHESES = new RegExp(`\\(\\s*(${SIZE_WORD})\\s*\\)\\s*(?=${UNIT})`, "giu");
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
    .replace(SIZE_IN_PARENTHESES, "$1 ")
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

/**
 * Samme enhet eller vare ved begge tallene («1 cup to 2 cups», «1 onion or 2 onions»). En vare må stå
 * alene: «1 egg or 2 egg whites» er to ulike varer, ikke et intervall.
 */
const SAME_UNIT = `(?=${UNIT}|\\p{L}+\\s*(?:$|[,;()]))\\k<unit>(?:e?s|e?r|e)?(?!\\p{L})`;
/** «2–3 dl», og intervaller der enheten eller varen står ved begge tallene. */
const NUMBER_RANGE = new RegExp(
  `(?<!\\d|\\d[.,/])(?:(?<low>${SINGLE})\\s*${RANGE_LINK}\\s*(?<high>${SINGLE})|(?<lowOf>${SINGLE})\\s*(?<unit>\\p{L}+)\\s*${RANGE_LINK}\\s*(?<highOf>${SINGLE})\\s*${SAME_UNIT})`,
  "giu",
);

/** Et tallintervall i en normalisert tekst. Tallene er skrevet som i teksten («¼», «1 1/2»). */
export interface NumberRange {
  low: string;
  high: string;
  /** Teksten fra enheten eller varen og frem til neste intervall. */
  rest: string;
}

/** Alle tallintervallene i en normalisert tekst, også alder, tid og mål på biter. Ren funksjon. */
export function numberRanges(text: string): NumberRange[] {
  const matches = [...text.matchAll(NUMBER_RANGE)];
  return matches.map((match, index) => {
    const { low, high, lowOf, highOf, unit } = match.groups ?? {};
    const rest = text.slice(match.index + match[0].length, matches[index + 1]?.index);
    return {
      low: low ?? lowOf ?? "",
      high: high ?? highOf ?? "",
      rest: `${unit === undefined ? "" : ` ${unit}`}${rest}`,
    };
  });
}

/** Fjerner intervallene, så ingen av endepunktene kan leses som en eksakt mengde. */
export function withoutNumberRanges(text: string): string {
  return text.replace(NUMBER_RANGE, "…");
}
