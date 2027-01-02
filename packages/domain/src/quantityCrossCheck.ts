import {
  ARTICLE,
  FRACTION_CHARS,
  IMPRECISE_SOURCE_UNITS,
  IMPRECISE_UNIT_TOLERANCE,
  lookupUnit,
  normalizeQuantityText,
  numberRanges,
  readLeadingNumber,
  UNIT,
  unicodeFraction,
  withoutNumberRanges,
} from "./quantityNotation";
import {
  sourceQuantityRange,
  withHighestWeightInParentheses,
  type SourceQuantityRange,
} from "./quantityRange";
import { countedUnitsAfterNumber } from "./packageWeightNote";
import type { RecipeIngredient } from "./recipe";
import { ML_PER_SS, ML_PER_TS, type CanonicalUnit, type DisplayUnit } from "./units";

/**
 * Deterministisk mengde-kryssjekk for standardiseringssteget (ADR 0101).
 *
 * Bakgrunn: ekstraksjon/standardisering (ADR 0052 steg 4–6) er LLM-steg. Når en agent leser av
 * et TALL fra en rå ingredienslinje («2 dl fløte» → mengde 2, enhet dl → 200 ml) er det den ene
 * gråsonen der en LLM tar i numeriske data. Ikke-forhandlelig prinsipp: numeriske fakta skal være
 * etterprøvbare deterministisk, aldri stole blindt på modellens tallavlesning.
 *
 * Denne modulen re-parser kildens ingredienslinjer med ren, deterministisk kode og sjekker at hver
 * eksplisitt oppgitte masse-/volummengde i kilden gjenfinnes som kanonisk mengde i oppskriftsutkastet.
 * Den er bevisst KONSERVATIV: den flagger bare når kilden utvetydig oppgir en mengde i en kjent
 * masse-/volumenhet, og den mengden ikke finnes igjen. Tellinger («2 gulrøtter», «2 fedd»),
 * upresise/densitetsavhengige enheter («1 cup», «1 oz»), tvetydig gruppert
 * tusenskille («1,000 g» – engelsk tusen eller desimal?) og linjer uten ledende tall hoppes over
 * (returnerer `null`), så normal restrukturering ikke gir falske treff. Et intervall («2–3 dl») leses som
 * høyeste verdi ({@link sourceQuantityRange}).
 */

/** En kanonisk masse-/volummengde re-parset deterministisk fra en kildelinje. */
export interface ParsedSourceQuantity {
  /** Kildelinjen mengden ble lest fra (uendret, for feilmeldinger). */
  readonly line: string;
  /** Kanonisk mengde i gram (masse) eller milliliter (volum). */
  readonly quantity: number;
  /** Kanonisk enhet. */
  readonly unit: CanonicalUnit;
}

/** Mengde uten samsvar i oppskriftsutkastet (kandidat for needs_review). */
export interface QuantityMismatch {
  readonly line: string;
  /** Kanonisk mengde kilden oppgir. */
  readonly sourceQuantity: number;
  readonly unit: CanonicalUnit;
}

/** Leser et tvetydig kildemål fra starten av teksten («½ cup oil»), eller `null`. */
function readImpreciseQuantity(text: string): {
  value: number;
  factors: readonly number[];
  unit: CanonicalUnit;
  /** Antall tegn målet opptar, fra starten av teksten. */
  length: number;
} | null {
  const leading = readLeadingNumber(text);
  if (leading === null || !(leading.value > 0)) return null;
  const rest = leading.rest.toLowerCase().replace(/^[\s-]+/, "");
  for (const { words, factors, unit } of IMPRECISE_SOURCE_UNITS) {
    const word = words.find(
      (candidate) => rest.startsWith(candidate) && !/^\p{L}/u.test(rest.slice(candidate.length)),
    );
    if (word === undefined) continue;
    const length = text.length - rest.length + word.length;
    return { value: leading.value, factors, unit, length };
  }
  return null;
}

/**
 * Re-parser en rå ingredienslinje deterministisk til en kanonisk masse-/volummengde.
 * Returnerer `null` når linjen ikke utvetydig starter med et tall fulgt av en KJENT masse-/
 * volumenhet (da hopper kryssjekken over linjen – ingen gjetting, ingen falske treff).
 */
export function parseSourceMassOrVolume(line: string): ParsedSourceQuantity | null {
  const measure = readMeasure(line);
  return measure && { line, quantity: measure.quantity, unit: measure.unit };
}

/** Som {@link parseSourceMassOrVolume}, med hvor mange tegn mengden opptar fra starten av teksten. */
function readMeasure(
  text: string,
): { quantity: number; unit: CanonicalUnit; length: number } | null {
  const leading = readLeadingNumber(text);
  if (leading === null || !(leading.value > 0)) return null;

  // Første «ord» etter tallet skal være enheten. Tillat at enheten henger på tallet (200g).
  const unitMatch = /^\s*([a-zæøåA-ZÆØÅ]+)\.?/.exec(leading.rest);
  if (!unitMatch || unitMatch[1] === undefined) return null;
  const conversion = lookupUnit(unitMatch[1]);
  if (!conversion) return null;

  return {
    quantity: leading.value * conversion.factor,
    unit: conversion.unit,
    length: text.length - leading.rest.length + unitMatch[0].length,
  };
}

/** Tar to kanoniske mengder for å være «samme» (tett toleranse – omregningene er eksakte). */
function quantitiesMatch(a: number, b: number): boolean {
  return Math.abs(a - b) <= toleranceOf(a);
}

const toleranceOf = (quantity: number): number => Math.max(0.5, quantity * 0.005);

/** De mulige omregningene av et tvetydig kildemål («4 oz»). */
const convertedAmounts = ({
  value,
  factors,
}: {
  value: number;
  factors: readonly number[];
}): StatedAmount[] =>
  factors.map((factor) => ({
    value: value * factor,
    tolerance: value * factor * IMPRECISE_UNIT_TOLERANCE,
  }));

const APPROXIMATELY =
  /^\s*(?:(?:ca|about|approx|approximately|around|omtrent|rundt)(?!\p{L})\.?\s*)?/iu;
/** Neste skrivemåte av samme mengde («(15 ml / 12 g)»), eller en merknad etter vekten («(300 g, anslått vekt)»). */
const NEXT_IN_PARENTHESES = /^\s*(?:[/=,;]|(?:or|eller)(?!\p{L}))\s*/iu;

/**
 * Vekten kilden oppgir ved siden av et volum: «4 ss misopaste (70 g)» og «1 dl/60 g mel». Prompten ber om
 * gramtallet da, så det er like riktig som volumet. Parentesen må gi vekten alene; «(60 g fett)» sier noe annet.
 */
function weightsBesideVolume(text: string): StatedAmount[] {
  const first = readMeasure(text);
  if (first?.unit !== "ml") return [];
  const weights: StatedAmount[] = [];
  const read = (tail: string): number | null => {
    const measure = readMeasure(tail);
    if (measure) {
      const { quantity: value, unit, length } = measure;
      if (unit === "g") weights.push({ value, tolerance: toleranceOf(value) });
      return length;
    }
    const imprecise = readImpreciseQuantity(tail);
    if (imprecise?.unit === "g") {
      weights.push(...convertedAmounts(imprecise));
    }
    return imprecise?.length ?? null;
  };

  const rest = text.slice(first.length);
  const slash = /^\s*\/\s*/u.exec(rest);
  if (slash) read(rest.slice(slash[0].length));
  for (const { 1: content = "" } of rest.matchAll(/\(([^()]*)\)/gu)) {
    const before = weights.length;
    let tail = content.replace(APPROXIMATELY, "");
    for (;;) {
      const length = read(tail);
      if (length === null) break;
      tail = tail.slice(length);
      const next = NEXT_IN_PARENTHESES.exec(tail);
      if (next === null) {
        // «(60 g fett)»: tallet gjelder noe annet enn varen.
        if (tail.trim() !== "") weights.length = before;
        break;
      }
      tail = tail.slice(next[0].length).replace(APPROXIMATELY, "");
    }
  }
  return weights;
}

/**
 * Kryssjekker at hver eksplisitt masse-/volummengde i kildens ingredienslinjer gjenfinnes som
 * kanonisk mengde i oppskriftsutkastet. Returnerer mengdene som IKKE har et samsvar – tom liste
 * betyr at alt deterministisk avlesbart stemmer.
 *
 * Hver mengde i utkastet dekker bare én kildelinje, så to like kildemengder krever to like mengder i
 * utkastet. Oppgir linjen også vekten («4 ss (70 g)»), godtas begge. Linjene fordeles samlet, så en linje med to
 * mål ikke tar mengden en annen linje trenger. Tellinger og ukjente enheter hoppes over (de re-parses til `null`).
 */
export function crossCheckIngredientQuantities(
  ingredientLines: readonly string[],
  ingredients: readonly RecipeIngredient[],
): QuantityMismatch[] {
  const sources = ingredientLines.flatMap((line) => {
    const text = sourceQuantityRange(line)?.highText ?? line;
    const parsed = parseSourceMassOrVolume(text);
    return parsed ? [{ ...parsed, line, weights: weightsBesideVolume(text) }] : [];
  });
  const coveredBy = sources.map(({ quantity, unit, weights }) =>
    ingredients.flatMap(({ canonicalQuantity, canonicalUnit }, position) =>
      canonicalQuantity !== undefined &&
      ((canonicalUnit === unit && quantitiesMatch(quantity, canonicalQuantity)) ||
        (canonicalUnit === "g" &&
          weights.some(({ value, tolerance }) => Math.abs(value - canonicalQuantity) <= tolerance)))
        ? [position]
        : [],
    ),
  );

  const usedBy = new Map<number, number>();
  /** Gir kilden en mengde i utkastet, om nødvendig ved å flytte en annen kilde til en mengde den også godtar. */
  const assign = (source: number, tried: Set<number>): boolean =>
    coveredBy[source]!.some((position) => {
      if (tried.has(position)) return false;
      tried.add(position);
      const other = usedBy.get(position);
      if (other !== undefined && !assign(other, tried)) return false;
      usedBy.set(position, source);
      return true;
    });
  return sources.flatMap(({ line, quantity, unit }, source) =>
    assign(source, new Set()) ? [] : [{ line, sourceQuantity: quantity, unit }],
  );
}

/** Visningsenhet → kanonisk mengde per enhet (`stk` er en ren telling og har ingen). */
const DISPLAY_UNIT_TO_CANONICAL: Record<string, { factor: number; unit: CanonicalUnit }> = {
  g: { factor: 1, unit: "g" },
  ml: { factor: 1, unit: "ml" },
  ts: { factor: ML_PER_TS, unit: "ml" },
  ss: { factor: ML_PER_SS, unit: "ml" },
};

/**
 * Posisjoner der et tall eller en unicode-brøk starter: ikke midt i et tall («½» i «1 ½»), ikke i et ord
 * («B-12») og ikke som en øvre grense («opp til 2 ss»).
 */
function numberStarts(text: string): number[] {
  return [...text.matchAll(NUMBER_START_IN_TEXT)].map((match) => match.index);
}

const NUMBER_START_IN_TEXT = new RegExp(
  `(?<!\\d[.,/]|[\\d${FRACTION_CHARS}]|\\p{L}-|\\b(?:til|up\\s+to)\\s+)(?:\\d|[${FRACTION_CHARS}])(?<!\\d\\s+(?:[${FRACTION_CHARS}]|\\d(?=\\d*/\\d)))`,
  "giu",
);

/** En mengde i gram eller milliliter, med slingringsmonnet omregningen gir. */
interface StatedAmount {
  value: number;
  tolerance: number;
}

/** «1 lb 4 oz» og «1 cup + 2 tbsp»: to mål rett etter hverandre er én mengde. */
const ADDED_MEASURE = /^\s*(?:(?:\+|&|,|plus|pluss|and|og)\s*)?$/iu;
/** «2 x 400 g» og «2 cans (400 g each)»: målet gjelder hver enhet. */
const PER_PACKAGE = new RegExp(`^\\s*(?:[x×*]|${UNIT})?\\s*(?:of|med|à)?\\s*\\(?$`, "iu");

/** Mengdene teksten oppgir i enheten, hver med de mulige omregningene: enkeltvis, summert og ganget opp. */
function statedAmounts(text: string, unit: CanonicalUnit): StatedAmount[][] {
  const measures: { start: number; end: number; amounts: StatedAmount[] }[] = [];
  const counts: { value: number; end: number }[] = [];
  for (const start of numberStarts(text)) {
    const tail = text.slice(start);
    const parsed = readMeasure(tail);
    const imprecise = readImpreciseQuantity(tail);
    if (parsed?.unit === unit) {
      const amounts = [{ value: parsed.quantity, tolerance: toleranceOf(parsed.quantity) }];
      measures.push({ start, end: start + parsed.length, amounts });
    } else if (imprecise?.unit === unit) {
      const amounts = convertedAmounts(imprecise);
      measures.push({ start, end: start + imprecise.length, amounts });
    } else if (!parsed && !imprecise) {
      const leading = readLeadingNumber(tail);
      if (leading) counts.push({ value: leading.value, end: text.length - leading.rest.length });
    }
  }
  return measures.flatMap(({ start, amounts }) => {
    const before = measures.find(
      (other) => other.end <= start && ADDED_MEASURE.test(text.slice(other.end, start)),
    );
    const count = counts.find(
      (other) => other.end <= start && PER_PACKAGE.test(text.slice(other.end, start)),
    );
    return [
      amounts,
      ...(before
        ? [
            amounts.flatMap((amount) =>
              before.amounts.map((first) => ({
                value: first.value + amount.value,
                tolerance: first.tolerance + amount.tolerance,
              })),
            ),
          ]
        : []),
      ...(count
        ? [
            amounts.map(({ value, tolerance }) => ({
              value: value * count.value,
              tolerance: tolerance * count.value,
            })),
          ]
        : []),
    ];
  });
}

/** Et tall eller en brøk i løpende tekst, også midt i en setning («ta vare på 2,4 dl»). */
const NUMBER_IN_TEXT = new RegExp(`\\d+(?:[.,/]\\d+)?|[${FRACTION_CHARS}]`, "gu");
/**
 * Er `stated` mengden `value`, eller `value` avrundet til to eller flere gjeldende siffer? Tekst til leseren
 * rundes av («237 ml» → «2,4 dl»), men et annet tall i nærheten («235 ml») er ikke samme mengde.
 */
function isRoundingOf(stated: number, value: number): boolean {
  const same = (other: number) => Math.abs(stated - other) < 1e-6 * value;
  const magnitude = Math.floor(Math.log10(value));
  return (
    same(value) ||
    [1, 2, 3].some((digits) => {
      const step = 10 ** (magnitude - digits);
      return same(Math.round(value / step + 1e-9) * step);
    })
  );
}

/**
 * Tallene i en ny tekst som ikke følger av grunnlaget: tekstene den bygger på, eller mengdene på
 * oppskriftslinjene («2,4 dl» følger av 237 ml). Tid, temperatur og antall må stå i en av tekstene. Tall
 * skrevet med bokstaver leses ikke. Ren funksjon.
 */
export function numbersWithoutBasis(
  text: string,
  basis: { texts: readonly string[]; lines: readonly QuantifiedLine[] },
): string[] {
  const stated = new Set(
    basis.texts.flatMap((item) => (item.match(NUMBER_IN_TEXT) ?? []).map(readNumber)),
  );
  const amounts = basis.lines.flatMap(({ displayQuantity, displayUnit }) => {
    const unit = displayUnit ? DISPLAY_UNIT_TO_CANONICAL[displayUnit] : undefined;
    return displayQuantity && unit
      ? [{ value: displayQuantity * unit.factor, unit: unit.unit }]
      : [];
  });
  let measuredTo = 0;
  return [...text.matchAll(NUMBER_IN_TEXT)].flatMap(({ 0: number, index }) => {
    if (index < measuredTo) return []; // «½» i «1 ½ dl»
    const measure = readMeasure(text.slice(index));
    if (measure === null) return stated.has(readNumber(number)) ? [] : [number];
    const { quantity: displayQuantity, unit: displayUnit, length } = measure;
    measuredTo = index + length;
    const supported =
      quantityFoundInText(basis.texts, { displayQuantity, displayUnit }) ||
      amounts.some(
        ({ value, unit }) => unit === displayUnit && isRoundingOf(displayQuantity, value),
      );
    return supported ? [] : [text.slice(index, index + length)];
  });
}

const readNumber = (text: string): number => readLeadingNumber(text)?.value ?? Number.NaN;

/** Oppgir teksten en vekt («4 sprigs (5 g)»)? */
export function statesMass(text: string): boolean {
  return statedAmounts(normalizeQuantityText(text), "g").length > 0;
}

/** Oppgir teksten en vekt eller et volum («1 pack (10 oz)»)? */
export function statesMassOrVolume(text: string): boolean {
  const normalized = normalizeQuantityText(text);
  return (["g", "ml"] as const).some((unit) => statedAmounts(normalized, unit).length > 0);
}

/**
 * Finnes mengden igjen i teksten (ADR 0101, ADR 0181)? Når en agent setter en mengde på en
 * oppskriftslinje, skal tallet kunne leses deterministisk ut av oppskriftens egen tekst (notat,
 * rålinje) – ellers er det et anslag, og det er et menneskelig valg (prinsipp 9).
 *
 * - g/ml/ts/ss: et tall fulgt av en kjent masse-/volumenhet som gir samme kanoniske mengde
 *   («2 ss» = 30 ml, «0,3 dl» = 30 ml).
 * - tvetydige kildemål («½ cup», «4 oz»): godtas når mengden er en riktig omregning av målet.
 * - stk: et tall som ikke er fulgt av en masse-/volumenhet, med nøyaktig samme verdi («¼ chili»).
 *
 * Teksten leses i samme form som i `statesQuantity` («two eggs» er 2 stk, «en halv kopp» er ½ cup), så
 * en mengde som oppdages, også kan settes. Av et intervall («1–2 ss», «2 or 3 cups») gjenfinnes bare
 * høyeste verdi (#616). «Ca.»-anslag uten tall og relative mengder gjenfinnes ikke. Ren funksjon.
 */
export function quantityFoundInText(
  texts: readonly string[],
  quantity: { displayQuantity: number; displayUnit: string },
): boolean {
  if (quantity.displayUnit === "stk")
    return countsInText(texts, quantity.displayQuantity).length > 0;
  const target = DISPLAY_UNIT_TO_CANONICAL[quantity.displayUnit];
  if (!target) return false;
  const wanted = quantity.displayQuantity * target.factor;
  return texts.some((text) =>
    statedAmounts(highestOnly(text), target.unit).some((amounts) =>
      amounts.some(({ value, tolerance }) => Math.abs(wanted - value) <= tolerance),
    ),
  );
}

/** Teksten i lesbar form, med bare høyeste verdi av et intervall. */
function highestOnly(text: string): string {
  const range = sourceQuantityRange(text);
  if (range !== null) return range.highText;
  const normalized = normalizeQuantityText(text);
  return withoutNumberRanges(withHighestWeightInParentheses(normalized) ?? normalized);
}

/** Teksten etter hvert sted som oppgir nettopp dette antallet, uten masse- eller volummål. */
function countsInText(texts: readonly string[], count: number): string[] {
  return texts.map(highestOnly).flatMap((text) =>
    numberStarts(text).flatMap((start) => {
      const tail = text.slice(start);
      if (parseSourceMassOrVolume(tail) || readImpreciseQuantity(tail)) return [];
      const leading = readLeadingNumber(tail);
      return leading !== null && Math.abs(leading.value - count) < 1e-9 ? [leading.rest] : [];
    }),
  );
}

/**
 * Teller antallet det samme som i teksten? «2 cloves of garlic» er to fedd, ikke to hele hvitløk, og må ha
 * `countedUnit` «fedd». `expected` er enhetene teksten kan mene; tom når delen er ukjent, `null` for hele
 * stykker. Er ingrediensen selv delen («Kyllingfilet», «Laurbærblad»), er hver del et helt stykke. Ren funksjon.
 */
export function countedUnitCheck(
  texts: readonly string[],
  { displayQuantity, countedUnit }: { displayQuantity: number; countedUnit?: string },
  ingredientName = "",
): { ok: true } | { ok: false; expected: string[] | null } {
  const [rest] = countsInText(texts, displayQuantity);
  const counted = rest === undefined ? null : countedUnitsAfterNumber(rest);
  const isNamedAsPart = counted?.some((unit) =>
    new RegExp(`${unit}(?!\\p{L})`, "iu").test(ingredientName),
  );
  const expected = isNamedAsPart ? null : counted;
  const matches =
    expected === null
      ? countedUnit === undefined
      : countedUnit !== undefined && expected.includes(countedUnit);
  return matches ? { ok: true } : { ok: false, expected };
}

/**
 * Fjerner en vekt modellen har anslått på en telt linje («3 skiver» → 90 g). Vekten av et stykke eller
 * en del («skive», «fedd») skal komme fra ingrediensens kildebelagte fakta (`gramPerPiece`,
 * `gramPerCountedUnit`), og mangler ellers synlig (prinsipp 9, #674). Vekten beholdes bare når
 * kildelinjen selv oppgir den, samlet eller per stykk («2 cans (400 g each)»). Ren funksjon.
 */
export function withoutEstimatedPieceMass(line: RecipeIngredient): RecipeIngredient {
  const { canonicalQuantity, canonicalUnit, ...rest } = line;
  if (line.displayUnit !== "stk" || canonicalQuantity === undefined || !canonicalUnit) return line;
  const count = line.displayQuantity ?? 1;
  const statedInSource = [canonicalQuantity, canonicalQuantity / count].some((displayQuantity) =>
    quantityFoundInText(line.sourceLines ?? [], { displayQuantity, displayUnit: canonicalUnit }),
  );
  return statedInSource ? line : rest;
}

/** «1 (225 g) steak», «1 ea. (1.8 kg) chicken» og «4 chicken breasts (8 oz each)»: det mellom antallet og vekten. */
const WEIGHT_AFTER_COUNT = /^(?<between>[^\d(),;]*)\((?<content>[^()]*)\)/iu;
const EACH = /^\s*(?:each|hver|per|pr)(?!\p{L})/iu;

/**
 * Linjene med vekten kilden oppgir som et intervall. Teller to linjer av samme kildelinje («1 (1–2 kg) chicken and 1
 * lemon»), vet ikke koden hvilken vekten gjelder, og velger ikke. Ren funksjon.
 */
export function withWeightsFromSourceRange(
  ingredients: readonly RecipeIngredient[],
): RecipeIngredient[] {
  const weighed = ingredients.map(withWeightFromSourceRange);
  const isShared = (position: number): boolean =>
    weighed.some(
      (line, index) =>
        index !== position &&
        line !== ingredients[index] &&
        line.sourceLines?.[0] === weighed[position]!.sourceLines?.[0],
    );
  return ingredients.map((line, position) => (isShared(position) ? line : weighed[position]!));
}

/**
 * Setter vekten på en telt linje når kilden oppgir den som et intervall: «1 (170–225 g) steak» veier 225 g (#1124).
 * Kildens vekt går foran stykkvekten til ingrediensen. Er det flere stykker, må det være klart at vekten gjelder hvert
 * av dem: antallet står rett foran parentesen («4 (6–8 oz) fillets»), eller kilden sier det («6–8 oz each»). «3 ea.
 * (243–456 g)» kan være vekten av alle tre, så der velger ikke koden. En linje som alt har vekt, røres ikke. Ren
 * funksjon.
 */
function withWeightFromSourceRange(line: RecipeIngredient): RecipeIngredient {
  const [sourceLine, ...others] = line.sourceLines ?? [];
  if (
    sourceLine === undefined ||
    others.length > 0 ||
    line.displayUnit !== "stk" ||
    line.canonicalQuantity !== undefined
  ) {
    return line;
  }
  const text = withHighestWeightInParentheses(normalizeQuantityText(sourceLine.trim()));
  const count = text === null ? null : readLeadingNumber(text);
  if (count === null || count.value !== line.displayQuantity) return line;
  const { between = "", content } = WEIGHT_AFTER_COUNT.exec(count.rest)?.groups ?? {};
  if (content === undefined) return line;
  const weight = content.replace(APPROXIMATELY, "");
  const exact = readMeasure(weight);
  const imprecise = exact ? null : readImpreciseQuantity(weight);
  const grams = exact?.quantity ?? (imprecise && imprecise.value * imprecise.factors[0]!);
  const measure = exact ?? imprecise;
  if (!grams || measure?.unit !== "g") return line;
  const after = weight.slice(measure.length);
  const isEach = EACH.test(after);
  // «(60–70 g fat)»: tallet gjelder noe annet enn varen.
  if (!isEach && !/^\s*(?:$|[/=,;])/u.test(after)) return line;
  if (count.value !== 1 && between.trim() !== "" && !isEach) return line;
  return { ...line, canonicalQuantity: Math.round(grams * count.value), canonicalUnit: "g" };
}

/** «a lemon», «saft av en sitron»: artikkelen er antallet når modellen har skrevet ett stykk. */
const SINGLE_ITEM = new RegExp(`(?<!\\p{L})(?:${ARTICLE}|én|ett|one)(?!\\p{L})`, "iu");
/** «et par egg» er to, og «1,000 g» er tusen gram når det er slik mengden er skrevet av. */
const loosely = (text: string): string =>
  text
    .replace(/(?<!\p{L})(?:a\s+(?:couple|pair)(?:\s+of)?|et\s+par)(?!\p{L})/giu, "2")
    .replace(/(\d)[.,](?=\d{3}(?!\d))/gu, "$1");

/**
 * Oppskriftslinjer med en mengde kilden ikke oppgir (#689): posisjon → forklaring. Mengden skal kunne
 * leses ut av kildelinjene linjen bygger på, eller av trinnene når ingrediensen bare er nevnt der. Ellers
 * har modellen anslått den («Potatoes» → 800 g), eller gjort volum eller antall om til en gjettet vekt.
 * Ren funksjon.
 */
export function quantitiesNotInSource(
  ingredients: readonly QuantifiedLine[],
  sourceSteps: readonly string[],
): Map<number, string> {
  const unsupported = new Map<number, string>();
  ingredients.forEach(({ sourceLines, displayQuantity, displayUnit }, position) => {
    if (!displayQuantity || !displayUnit) return;
    const texts = sourceLines ?? sourceSteps;
    if (
      quantityFoundInText([...texts, ...texts.map(loosely)], { displayQuantity, displayUnit }) ||
      (displayUnit === "stk" &&
        displayQuantity === 1 &&
        texts.some((text) => SINGLE_ITEM.test(text)))
    ) {
      return;
    }
    const written = `${displayQuantity} ${displayUnit}`;
    unsupported.set(
      position,
      sourceLines
        ? `Kilden sier «${sourceLines.join("», «")}», men linjen har ${written}.`
        : `En linje uten kildelinje har ${written}, men trinnene oppgir ikke mengden.`,
    );
  });
  return unsupported;
}

/** Høyeste verdi i intervallet, i visningsenheter («14–16 oz» → 454 g, «2–3 tbsp» → 3 ss). */
function highestQuantity(range: SourceQuantityRange): {
  displayQuantity: number;
  displayUnit: DisplayUnit;
} {
  const parsed = parseSourceMassOrVolume(range.highText);
  if (parsed) {
    const perUnit = parsed.quantity / range.high;
    const spoon = perUnit === ML_PER_SS ? "ss" : perUnit === ML_PER_TS ? "ts" : null;
    if (spoon !== null && parsed.unit === "ml") {
      return { displayQuantity: range.high, displayUnit: spoon };
    }
    return { displayQuantity: parsed.quantity, displayUnit: parsed.unit };
  }
  const imprecise = readImpreciseQuantity(range.highText);
  return imprecise
    ? {
        displayQuantity: Math.round(imprecise.value * imprecise.factors[0]!),
        displayUnit: imprecise.unit,
      }
    : { displayQuantity: range.high, displayUnit: "stk" };
}

/** Feltene intervallregelen trenger, både i domeneobjektet og i agent-API-ets visning. */
interface QuantifiedLine {
  sourceLines?: readonly string[] | undefined;
  displayQuantity?: number | null | undefined;
  displayUnit?: string | null | undefined;
}

/** Intervallet linjen bygger på, når den har mengde og nettopp én kildelinje (ellers er den en sum). */
function lineRange(
  line: QuantifiedLine,
): { sourceLine: string; range: SourceQuantityRange; followsRule: boolean } | null {
  const [sourceLine, ...others] = line.sourceLines ?? [];
  const { displayQuantity, displayUnit } = line;
  if (sourceLine === undefined || others.length > 0 || !displayQuantity || !displayUnit)
    return null;
  const range = sourceQuantityRange(sourceLine);
  if (range === null) return null;
  const followsRule = quantityFoundInText([sourceLine], { displayQuantity, displayUnit });
  return { sourceLine, range, followsRule };
}

/**
 * Oppskriftslinjer der kilden oppgir et intervall, men mengden ikke er høyeste verdi: posisjon →
 * forklaring og kildelinje. Deler flere linjer samme kildelinje, holder det at én følger regelen. Ren
 * funksjon.
 */
export function quantitiesNotHighestInRange(
  ingredients: readonly QuantifiedLine[],
): Map<number, { sourceLine: string; explanation: string }> {
  const lines = ingredients.map(lineRange);
  const settled = new Set(lines.flatMap((line) => (line?.followsRule ? [line.sourceLine] : [])));
  const wrong = new Map<number, { sourceLine: string; explanation: string }>();
  lines.forEach((line, position) => {
    if (line === null || settled.has(line.sourceLine)) return;
    const { displayQuantity, displayUnit } = highestQuantity(line.range);
    wrong.set(position, {
      sourceLine: line.sourceLine,
      explanation: `Kilden oppgir et intervall («${line.sourceLine}»). Da regner vi med høyeste verdi: ${displayQuantity} ${displayUnit}.`,
    });
  });
  return wrong;
}

/**
 * Kildelinjen når den oppgir et intervall som gjelder linjen på `position`. Ikke når mengden er en sum av
 * flere kildelinjer, eller når en annen linje fra samme kildelinje alt har høyeste verdi («2–3 slices of
 * bread, buttered»: intervallet gjelder brødet, ikke smøret). Ren funksjon.
 */
export function rangeSourceLine(
  ingredients: readonly QuantifiedLine[],
  position: number,
): string | undefined {
  const [sourceLine, ...others] = ingredients[position]?.sourceLines ?? [];
  if (sourceLine === undefined || others.length > 0) return undefined;
  if (sourceQuantityRange(sourceLine) === null) return undefined;
  const settledByOther = ingredients.some((line, index) => {
    const found = index === position ? null : lineRange(line);
    return found?.followsRule === true && found.sourceLine === sourceLine;
  });
  return settledByOther ? undefined : sourceLine;
}

/**
 * Nedre verdi i samme enhet som `highest`, ut fra forholdet mellom endepunktene. Bare til visning, og
 * rundes derfor av: hele tall fra 100, ellers tre sifre («2–3 cups» → 473 ml). Ren funksjon.
 */
export function minimumOfRange(highest: number, range: { low: number; high: number }): number {
  const value = (highest * range.low) / range.high;
  return value >= 100 ? Math.round(value) : Number(value.toPrecision(3));
}

/**
 * Setter nedre verdi (`displayQuantityMin`) fra kildelinjen på en linje som regnes med høyeste verdi, så
 * leseren ser hele intervallet. Koden bestemmer den alltid: en verdi som ikke følger av kildelinjen,
 * fjernes. Ren funksjon.
 */
export function withSourceRange(line: RecipeIngredient): RecipeIngredient {
  const { displayQuantityMin: _previous, ...rest } = line;
  const found = lineRange(line);
  if (!found?.followsRule || rest.displayQuantity === undefined) return rest;
  return { ...rest, displayQuantityMin: minimumOfRange(rest.displayQuantity, found.range) };
}

/**
 * En relativ mengde i oppskriftens tekst («ca. ¾ av tomatens vekt»): andelen (et tall mellom 0 og 1
 * fulgt av «av») og linjen den viser til (ADR 0184 pkt. 9). Linjen finnes ved at ingrediensnavnet står
 * i teksten etter «av», med bøyning («tomatens» treffer «Tomat»). Gir `null` når teksten har ingen eller
 * flere ulike andeler, et intervall, eller ingen eller flere linjer passer – da er valget et menneskelig
 * spørsmål. Tallet og linjen bestemmes av koden, aldri av en LLM. Ren funksjon.
 */
export function relativeQuantityReference(
  text: string,
  candidates: readonly { position: number; name: string }[],
): { factor: number; position: number } | null {
  if (numberRanges(normalizeQuantityText(text)).length > 0) return null;
  const found = new Map<number, string>();
  for (const match of text.matchAll(/\bav\b/giu)) {
    const expression = trailingNumberExpression(text.slice(0, match.index));
    if (expression === null) continue;
    const value = parseShareExpression(expression);
    // Ukjent tallsyntaks («1 ¼», «1 / 2», «1½») tolkes ikke: hele teksten gir ingen mengde.
    if (value === null) return null;
    if (value > 0 && value < 1) found.set(value, text.slice(match.index + match[0].length));
  }
  if (found.size !== 1) return null;
  const [factor, after] = [...found][0]!;
  const words: string[] = after.toLowerCase().match(/\p{L}+/gu) ?? [];
  const matches = candidates.filter((candidate) => {
    const stem = candidate.name.toLowerCase().match(/\p{L}+/u)?.[0];
    return stem !== undefined && stem.length >= 3 && words.some((word) => word.startsWith(stem));
  });
  return matches.length === 1 ? { factor, position: matches[0]!.position } : null;
}

const NUMBER_CHARS = new RegExp(`[\\d${FRACTION_CHARS}.,/ ]`, "u");
const NUMBER_START = new RegExp(`[\\d${FRACTION_CHARS}]`, "u");

/** Hele tallutrykket rett foran en posisjon («ca. ¾ » → «¾», «1 ¼ » → «1 ¼»), eller null. */
function trailingNumberExpression(before: string): string | null {
  let start = before.length;
  while (start > 0 && NUMBER_CHARS.test(before[start - 1]!)) start -= 1;
  const segment = before.slice(start);
  const first = segment.search(NUMBER_START);
  return first === -1 ? null : segment.slice(first).trim();
}

/**
 * En andel skrevet på én av de entydige måtene: unicode-brøk («¾»), brøk uten mellomrom («3/4») eller
 * desimaltall («0,75»). Alt annet (blandede tall, mellomrom i brøken) gir null.
 */
function parseShareExpression(expression: string): number | null {
  const unicode = unicodeFraction(expression);
  if (expression.length === 1 && unicode !== undefined) return unicode;
  const fraction = /^(\d+)\/(\d+)$/.exec(expression);
  if (fraction) return Number(fraction[2]) === 0 ? null : Number(fraction[1]) / Number(fraction[2]);
  const decimal = /^(\d+)(?:[.,](\d+))?$/.exec(expression);
  return decimal ? Number(`${decimal[1]}.${decimal[2] ?? "0"}`) : null;
}
