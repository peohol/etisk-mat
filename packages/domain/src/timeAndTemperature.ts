import {
  COUNT_WORD,
  countWordValue,
  RANGE_LINK,
  readLeadingNumber,
  SINGLE,
} from "./quantityNotation";

/**
 * Tider og temperaturer i oppskriftstekst (#689): leser dem med ren kode, på norsk og engelsk, så et
 * tall modellen skriver kan sammenlignes med det kilden oppgir. «Et par minutter» og «middels varme»
 * oppgir ikke noe tall og leses ikke.
 */

/** Et oppgitt tall eller intervall. For et enkelt tall er `low` og `high` like. */
export interface StatedRange {
  low: number;
  high: number;
  /** Teksten det ble lest fra. */
  text: string;
}

const MINUTES_PER: readonly { pattern: string; minutes: number }[] = [
  { pattern: "sekund(?:er)?|sek|seconds?|secs?", minutes: 1 / 60 },
  { pattern: "minutt(?:er)?|minutes?|mins?", minutes: 1 },
  { pattern: "timers?|time|hours?|hrs?|h", minutes: 60 },
  { pattern: "døgn|dag(?:er)?|days?", minutes: 24 * 60 },
  { pattern: "uker?|weeks?", minutes: 7 * 24 * 60 },
];
const TIME_UNIT = MINUTES_PER.map(({ pattern }) => pattern).join("|");
const VALUE = `(?:${SINGLE}|${COUNT_WORD})`;
/**
 * Ord som kan stå mellom tallet og enheten: «5–10 more minutes», «5 ekstra minutter», «2 hele timer» (#862).
 * De engelske står aldri foran «time», for «one more time» er ingen tid.
 */
const QUALIFIER =
  "(?:(?:more|additional|extra|further|full|whole)(?!\\s+time(?!\\p{L}))|ekstra|hel[et]?)";
/** «en time» og «an hour» er 1, men «one at a time» er ingen tid. */
const ONE = `(?:(?:en|et)(?=\\s+(?:${QUALIFIER}\\s+)?(?:minutt|time|døgn|dag|uke))|a(?:n(?:other)?)?(?=\\s+(?:${QUALIFIER}\\s+)?(?:minute|hour|day|week)))`;
const DURATION = new RegExp(
  `(?<![\\p{L}\\d.,/])(?:(?<low>${VALUE})\\s*${RANGE_LINK}\\s*)?(?<high>${VALUE}|${ONE})(?:[\\s-]+${QUALIFIER}(?=[\\s-]))?[\\s-]*(?<unit>${TIME_UNIT})(?!\\p{L})`,
  "giu",
);

/** Faste uttrykk med brøk («en halv time», «an hour and a half», «et kvarter») skrevet med tall. */
const SPELLED_TIMES: readonly [RegExp, string][] = [
  [/(?<!\p{L})(?:half\s+an?|an?\s+half)[\s-]+hours?(?!\p{L})/giu, "30 min"],
  [/(?<!\p{L})(?:(?:en|ein)\s+)?halv\s*time(?!\p{L})/giu, "30 min"],
  [/(?<!\p{L})(?:an?\s+)?quarter\s+of\s+an\s+hour(?!\p{L})/giu, "15 min"],
  [/(?<!\p{L})(?:three|3)[\s-]+quarters\s+of\s+an\s+hour(?!\p{L})/giu, "45 min"],
  [/(?<!\p{L})(?:tre|3)\s+kvarter(?!\p{L})/giu, "45 min"],
  [/(?<!\p{L})et\s+kvarter(?!\p{L})/giu, "15 min"],
  [/(?<!\p{L})halvannen\s+time(?!\p{L})/giu, "90 min"],
  [/(?<!\p{L})(?:an|one|1)\s+hour\s+and\s+a\s+half(?!\p{L})/giu, "90 min"],
];
/** «1 og en halv time», «two and a half hours». */
const AND_A_HALF = new RegExp(
  `(?<![\\p{L}\\d.,/])(${VALUE})\\s+(?:and\\s+a\\s+half|og\\s+en\\s+halv)(?=[\\s-]+(?:${TIME_UNIT})(?!\\p{L}))`,
  "giu",
);

const numberValue = (text: string): number =>
  countWordValue(text) ?? readLeadingNumber(text)?.value ?? 1;

const minutesPer = (unit: string): number =>
  MINUTES_PER.find(({ pattern }) => new RegExp(`^(?:${pattern})$`, "iu").test(unit))!.minutes;

/** Tidene teksten oppgir, i minutter. «1 hour 30 minutes» og «1 time og 30 min» er én tid. */
export function statedDurations(text: string): StatedRange[] {
  let plain = text
    .replace(/(\d)\s*[/⁄]\s*(?=\d)/gu, "$1/")
    .replace(AND_A_HALF, (_match, whole: string) => `${numberValue(whole)} 1/2`);
  for (const [pattern, minutes] of SPELLED_TIMES) plain = plain.replace(pattern, minutes);

  const found: (StatedRange & { end: number; unitMinutes: number })[] = [];
  for (const match of plain.matchAll(DURATION)) {
    const { low, high, unit } = match.groups as { low?: string; high: string; unit: string };
    const unitMinutes = minutesPer(unit);
    const highest = numberValue(high) * unitMinutes;
    const lowest = low === undefined ? highest : numberValue(low) * unitMinutes;
    const previous = found.at(-1);
    const between = previous && plain.slice(previous.end, match.index);
    const end = match.index + match[0].length;
    if (
      previous &&
      previous.unitMinutes > unitMinutes &&
      /^[\s,]*(?:(?:and|og|&)\s+)?$/iu.test(between!)
    ) {
      previous.low += lowest;
      previous.high += highest;
      previous.text += `${between}${match[0]}`;
      previous.end = end;
      previous.unitMinutes = unitMinutes;
    } else {
      found.push({ low: lowest, high: highest, text: match[0].trim(), end, unitMinutes });
    }
  }
  return found.map(({ low, high, text: stated }) => ({ low, high, text: stated }));
}

const TEMPERATURE = new RegExp(
  `(?<![\\p{L}\\d.,/])(?:(?<low>\\d+)\\s*(?:[°º]\\s*[CF]?\\s*)?${RANGE_LINK}\\s*)?(?<high>\\d+)\\s*(?:(?:[°º˚]|deg(?:rees?)?\\.?|grader)\\s*(?<scale>celsius|fahrenheit|[CF](?!\\p{L}))?|(?<bareScale>celsius|fahrenheit|[CF](?!\\p{L})))`,
  "giu",
);
/** Britisk gassmerke («gas mark 4», «gas mark ½», «regulo 6», «gassmerke 4»). «gas» alene leses ikke. */
const GAS_MARK = new RegExp(
  `(?<!\\p{L})(?:gas\\s*(?:mark|mk)|regulo|gassmerke)\\.?\\s*(?:(?<low>${SINGLE})\\s*${RANGE_LINK}\\s*)?(?<high>${SINGLE})`,
  "giu",
);
/** Omregning fra Fahrenheit rundes til hele fem eller ti grader («375 °F» → 190 °C). */
const CELSIUS_ROUNDING = 5;

interface StatedTemperature extends StatedRange {
  /** `undefined` når teksten bare sier «grader». */
  scale: "C" | "F" | undefined;
}

/**
 * Gassmerket i Fahrenheit: merke 1 er 275 °F, og hvert trinn er 25 °F. Under 1 er ¼ 225 °F og ½ 250 °F
 * (https://en.wikipedia.org/wiki/Gas_mark).
 */
const gasMarkToFahrenheit = (mark: number): number =>
  mark < 1 ? 200 + 100 * mark : 250 + 25 * mark;

function statedTemperatures(text: string): StatedTemperature[] {
  const gasMarks = [...text.matchAll(GAS_MARK)].map((match): StatedTemperature => {
    const { low, high } = match.groups as { low?: string; high: string };
    return {
      low: gasMarkToFahrenheit(numberValue(low ?? high)),
      high: gasMarkToFahrenheit(numberValue(high)),
      scale: "F",
      text: match[0].trim(),
    };
  });
  const degrees = [...text.matchAll(TEMPERATURE)].map((match): StatedTemperature => {
    const { low, high, scale, bareScale } = match.groups as Record<string, string | undefined>;
    const letter = (scale ?? bareScale)?.[0]?.toUpperCase();
    return {
      low: Number(low ?? high),
      high: Number(high),
      scale: letter === "C" || letter === "F" ? letter : undefined,
      text: match[0].trim(),
    };
  });
  return [...degrees, ...gasMarks];
}

/** Temperaturene i `texts` som ikke er i celsius (Fahrenheit eller gassmerke), slik de står i teksten. */
export function temperaturesNotInCelsius(texts: readonly string[]): string[] {
  return texts.flatMap((text) =>
    statedTemperatures(text)
      .filter(({ scale }) => scale === "F")
      .map((stated) => stated.text),
  );
}

const toCelsius = (fahrenheit: number): number => ((fahrenheit - 32) * 5) / 9;

/** Er temperaturen (celsius) den kilden oppgir, direkte eller regnet om fra Fahrenheit? */
function isSameTemperature(stated: StatedTemperature, source: StatedTemperature): boolean {
  const exact = stated.low === source.low && stated.high === source.high;
  if (exact && (stated.scale === source.scale || !stated.scale || !source.scale)) return true;
  return (
    stated.scale !== "F" &&
    source.scale !== "C" &&
    Math.abs(stated.low - toCelsius(source.low)) <= CELSIUS_ROUNDING &&
    Math.abs(stated.high - toCelsius(source.high)) <= CELSIUS_ROUNDING
  );
}

const sameMinutes = (a: number, b: number): boolean => Math.abs(a - b) < 0.01;

/**
 * Ordene som sier at en tid legger sammen flere steg. De må stå inntil tiden («18–22 minutter til sammen», «totalt 20
 * minutter»), for «kok opp igjen» og «til sammen seks boller» handler om noe annet.
 */
const SUM_BEFORE = /(?<!\p{L})(?:til sammen|i alt|totalt)\s+$/iu;
const SUM_AFTER = /^\s+(?:til sammen|i alt|totalt|igjen)(?!\p{L})/iu;

/** Står tiden i teksten som en sum? */
const isWrittenAsSum = (stated: StatedRange, text: string): boolean =>
  text
    .split(stated.text)
    .some(
      (before, index, parts) =>
        index < parts.length - 1 &&
        (SUM_BEFORE.test(before) || SUM_AFTER.test(parts[index + 1] ?? "")),
    );

/**
 * Er tiden summen av to eller flere tider som følger etter hverandre i kilden? Den som skal starte risen, må vite hvor
 * lenge gryten står, og det følger av kildens egne tider (10–12 og 8–10 minutter er 18–22).
 */
function isSumOfConsecutive(
  stated: StatedRange,
  accounts: readonly (readonly string[])[],
): boolean {
  return accounts.some((texts) => {
    const times = texts.flatMap(statedDurations);
    return times.some((first, start) => {
      let { low, high } = first;
      return times.slice(start + 1).some((next) => {
        low += next.low;
        high += next.high;
        return sameMinutes(low, stated.low) && sameMinutes(high, stated.high);
      });
    });
  });
}

/**
 * Tidene og temperaturene i `texts` som ikke finnes i `sourceTexts`, slik de står i teksten. Tider
 * sammenlignes på tvers av enheter («90 min» er «1½ time»), og grader regnes om fra Fahrenheit og
 * gassmerke. Et intervall må gjengis helt. Med `accounts` kan en tid teksten sier er en sum («18–22 minutter til
 * sammen»), være summen av tider som følger etter hverandre. Hver liste der er én hel gjengivelse av fremgangsmåten, så
 * kilden og uttrekket av den regnes hver for seg, og samme steg aldri telles to ganger. Ren funksjon.
 */
export function timesAndTemperaturesNotIn(
  texts: readonly string[],
  sourceTexts: readonly string[],
  accounts: readonly (readonly string[])[] = [],
): string[] {
  const durations = sourceTexts.flatMap(statedDurations);
  const temperatures = sourceTexts.flatMap(statedTemperatures);
  const isStated = (stated: StatedRange) =>
    durations.some(
      (source) => sameMinutes(source.low, stated.low) && sameMinutes(source.high, stated.high),
    );
  const isAllowedSum = (stated: StatedRange, text: string) =>
    isWrittenAsSum(stated, text) && isSumOfConsecutive(stated, accounts);
  return texts.flatMap((text) => [
    ...statedDurations(text)
      .filter((stated) => !isStated(stated) && !isAllowedSum(stated, text))
      .map((stated) => stated.text),
    ...statedTemperatures(text)
      .filter((stated) => !temperatures.some((source) => isSameTemperature(stated, source)))
      .map((stated) => stated.text),
  ]);
}

/** Er antallet sekunder en tid tekstene oppgir, eller ligger det i et intervall de oppgir? */
export function isStatedDuration(seconds: number, sourceTexts: readonly string[]): boolean {
  const minutes = seconds / 60;
  return sourceTexts
    .flatMap(statedDurations)
    .some(({ low, high }) => minutes >= low - 0.01 && minutes <= high + 0.01);
}
