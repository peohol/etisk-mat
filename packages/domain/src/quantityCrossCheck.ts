import {
  containsQuantityRange,
  FRACTION_CHARS,
  IMPRECISE_SOURCE_UNITS,
  IMPRECISE_UNIT_TOLERANCE,
  normalizeQuantityText,
  UNICODE_FRACTIONS,
  UNIT_TO_CANONICAL,
  withoutQuantityRanges,
} from "./quantityNotation";
import type { RecipeIngredient } from "./recipe";
import { ML_PER_SS, ML_PER_TS, type CanonicalUnit } from "./units";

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
 * upresise/densitetsavhengige enheter («1 cup», «1 oz»), intervaller («2–3 dl»), tvetydig gruppert
 * tusenskille («1,000 g» – engelsk tusen eller desimal?) og linjer uten ledende tall hoppes over
 * (returnerer `null`), så normal restrukturering ikke gir falske treff.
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

/** Slår opp enhetsordet; faller tilbake til entallsformen (engelsk flertall, f.eks. «grams»). */
function lookupUnit(word: string): { factor: number; unit: CanonicalUnit } | undefined {
  const lower = word.toLowerCase();
  if (UNIT_TO_CANONICAL[lower]) return UNIT_TO_CANONICAL[lower];
  if (lower.endsWith("s")) return UNIT_TO_CANONICAL[lower.slice(0, -1)];
  return undefined;
}

/**
 * Leser et ledende tall fra starten av teksten: heltall, desimal (komma eller punktum),
 * unicode-brøk (½), ascii-brøk (1/2) eller blandet tall (1 ½ / 1 1/2). Returnerer tallet og resten
 * av strengen, eller `null` når teksten ikke starter med et utvetydig tall. Intervaller (2-3, 2–3,
 * «2 til 3») gir bevisst `null` – vi gjetter ikke.
 */
function unicodeFraction(char: string | undefined): number | undefined {
  return char === undefined ? undefined : UNICODE_FRACTIONS[char];
}

const BARE_FRACTION = new RegExp(`^([${FRACTION_CHARS}])`);
const MIXED_FRACTION = new RegExp(`^\\s*([${FRACTION_CHARS}])`);

function readLeadingNumber(text: string): { value: number; rest: string } | null {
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
    .map(parseSourceMassOrVolume)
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
 * en mengde som oppdages, også kan settes. Intervaller («1–2 ss», «2 or 3 cups»), «ca.»-anslag uten tall
 * og relative mengder gjenfinnes ikke. Ren funksjon.
 */
export function quantityFoundInText(
  texts: readonly string[],
  quantity: { displayQuantity: number; displayUnit: string },
): boolean {
  const target = DISPLAY_UNIT_TO_CANONICAL[quantity.displayUnit];
  for (const rawText of texts) {
    const text = withoutQuantityRanges(normalizeQuantityText(rawText));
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
  if (containsQuantityRange(text)) return null;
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
