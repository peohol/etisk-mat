import {
  FRACTION_CHARS,
  IMPRECISE_SOURCE_UNITS,
  IMPRECISE_UNIT_TOLERANCE,
  lookupUnit,
  normalizeQuantityText,
  numberRanges,
  readLeadingNumber,
  unicodeFraction,
  withoutNumberRanges,
} from "./quantityNotation";
import { sourceQuantityRange, type SourceQuantityRange } from "./quantityRange";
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
function readImpreciseQuantity(
  text: string,
): { value: number; factors: readonly number[]; unit: CanonicalUnit } | null {
  const leading = readLeadingNumber(text);
  if (leading === null || !(leading.value > 0)) return null;
  const rest = leading.rest.toLowerCase().replace(/^[\s-]+/, "");
  const entry = IMPRECISE_SOURCE_UNITS.find(({ words }) =>
    words.some((word) => rest.startsWith(word) && !/^\p{L}/u.test(rest.slice(word.length))),
  );
  return entry ? { value: leading.value, factors: entry.factors, unit: entry.unit } : null;
}

/**
 * Re-parser en rå ingredienslinje deterministisk til en kanonisk masse-/volummengde.
 * Returnerer `null` når linjen ikke utvetydig starter med et tall fulgt av en KJENT masse-/
 * volumenhet (da hopper kryssjekken over linjen – ingen gjetting, ingen falske treff).
 */
export function parseSourceMassOrVolume(line: string): ParsedSourceQuantity | null {
  const leading = readLeadingNumber(line);
  if (leading === null || !(leading.value > 0)) return null;

  // Første «ord» etter tallet skal være enheten. Tillat at enheten henger på tallet (200g).
  const unitMatch = /^\s*([a-zæøåA-ZÆØÅ]+)\.?/.exec(leading.rest);
  if (!unitMatch || unitMatch[1] === undefined) return null;
  const conversion = lookupUnit(unitMatch[1]);
  if (!conversion) return null;

  return {
    line,
    quantity: leading.value * conversion.factor,
    unit: conversion.unit,
  };
}

/** Tar to kanoniske mengder for å være «samme» (tett toleranse – omregningene er eksakte). */
function quantitiesMatch(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(0.5, a * 0.005);
}

/**
 * Kryssjekker at hver eksplisitt masse-/volummengde i kildens ingredienslinjer gjenfinnes som
 * kanonisk mengde i oppskriftsutkastet. Returnerer mengdene som IKKE har et samsvar – tom liste
 * betyr at alt deterministisk avlesbart stemmer.
 *
 * Multiset-sjekk: hver matchende utkast-mengde «brukes opp», så to like kildemengder krever to like
 * mengder i utkastet. Tellinger og ukjente enheter hoppes over (de re-parses til `null`).
 */
export function crossCheckIngredientQuantities(
  ingredientLines: readonly string[],
  ingredients: readonly RecipeIngredient[],
): QuantityMismatch[] {
  const sourceQuantities = ingredientLines
    .map((line) => {
      const parsed = parseSourceMassOrVolume(sourceQuantityRange(line)?.highText ?? line);
      return parsed && { ...parsed, line };
    })
    .filter((parsed): parsed is ParsedSourceQuantity => parsed !== null);
  if (sourceQuantities.length === 0) return [];

  // Tilgjengelige kanoniske mengder i utkastet (g/ml), som forbrukes ved match.
  const available: { quantity: number; unit: CanonicalUnit }[] = ingredients
    .filter(
      (
        ingredient,
      ): ingredient is RecipeIngredient & {
        canonicalQuantity: number;
        canonicalUnit: CanonicalUnit;
      } => ingredient.canonicalQuantity !== undefined && ingredient.canonicalUnit !== undefined,
    )
    .map((ingredient) => ({
      quantity: ingredient.canonicalQuantity,
      unit: ingredient.canonicalUnit,
    }));

  const mismatches: QuantityMismatch[] = [];
  for (const source of sourceQuantities) {
    const index = available.findIndex(
      (candidate) =>
        candidate.unit === source.unit && quantitiesMatch(source.quantity, candidate.quantity),
    );
    if (index === -1) {
      mismatches.push({ line: source.line, sourceQuantity: source.quantity, unit: source.unit });
    } else {
      available.splice(index, 1);
    }
  }
  return mismatches;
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
  const target = DISPLAY_UNIT_TO_CANONICAL[quantity.displayUnit];
  for (const rawText of texts) {
    const text =
      sourceQuantityRange(rawText)?.highText ?? withoutNumberRanges(normalizeQuantityText(rawText));
    for (const start of numberStarts(text)) {
      const tail = text.slice(start);
      if (target) {
        const targetQuantity = quantity.displayQuantity * target.factor;
        const parsed = parseSourceMassOrVolume(tail);
        if (
          parsed &&
          parsed.unit === target.unit &&
          quantitiesMatch(parsed.quantity, targetQuantity)
        ) {
          return true;
        }
        const imprecise = readImpreciseQuantity(tail);
        if (
          imprecise?.unit === target.unit &&
          imprecise.factors.some((factor) => {
            const expected = imprecise.value * factor;
            return Math.abs(targetQuantity - expected) <= expected * IMPRECISE_UNIT_TOLERANCE;
          })
        ) {
          return true;
        }
      } else if (quantity.displayUnit === "stk") {
        if (parseSourceMassOrVolume(tail) || readImpreciseQuantity(tail)) continue;
        const leading = readLeadingNumber(tail);
        if (leading && Math.abs(leading.value - quantity.displayQuantity) < 1e-9) return true;
      }
    }
  }
  return false;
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
