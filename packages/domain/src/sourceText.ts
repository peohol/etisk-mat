import { COUNT_WORD, countWordValue, UNICODE_FRACTIONS } from "./quantityNotation";

/**
 * Gjenfinning av uthentet tekst i råkilden (#674, #689). Uthentingen gjøres av en modell, så koden
 * kontrollerer at det den siterer, og tallene den skriver, faktisk står i kilden. Rene funksjoner.
 */

const words = (text: string): string[] =>
  text
    .toLowerCase()
    .normalize("NFC")
    .split(/[^\p{L}\d]+/u)
    .filter(Boolean);

/** Råkilden uten HTML-merking, slik at «<b>4</b> porsjoner» finnes igjen som «4 porsjoner». */
const withoutMarkup = (rawSource: string): string => rawSource.replace(/<[^>]*>|&nbsp;/g, " ");

/** Står teksten ordrett i råkilden? Merking, tegnsetting og store bokstaver teller ikke. */
export function isQuotedFromSource(quote: string, rawSource: string): boolean {
  const quoted = words(quote);
  return (
    quoted.length > 0 &&
    ` ${words(withoutMarkup(rawSource)).join(" ")} `.includes(` ${quoted.join(" ")} `)
  );
}

/** Teller og nevner for hver unicode-brøk, så «½», «1/2» og «{{frac|1|2}}» gir de samme tallene. */
const FRACTION_DIGITS = new Map(
  Object.entries(UNICODE_FRACTIONS).map(([char, value]) => {
    const denominator = [2, 3, 4, 5, 6, 8].find(
      (candidate) => Math.abs(value * candidate - Math.round(value * candidate)) < 1e-9,
    )!;
    return [char, ` ${Math.round(value * denominator)} ${denominator} `];
  }),
);

const HTML_FRACTION = /&frac(\d)(\d);/g;

/** Alle heltallsleddene i teksten («1½» → 1, 1, 2; «2,5» → 2, 5). */
function digitGroups(text: string): string[] {
  const spelledOut = text
    .replace(HTML_FRACTION, " $1 $2 ")
    .replace(/&#(x[\da-f]{1,5}|\d{1,6});/gi, (_match, code: string) =>
      String.fromCodePoint(Number(/^x/i.test(code) ? `0${code}` : code)),
    )
    .replace(/./gsu, (char) => FRACTION_DIGITS.get(char) ?? char);
  return spelledOut.match(/\d+/g) ?? [];
}

const COUNT_WORDS_IN_TEXT = new RegExp(`(?<!\\p{L})${COUNT_WORD}(?!\\p{L})`, "giu");

/**
 * Tekstene som inneholder et tall råkilden ikke har, verken som siffer eller tallord. Uthentingen skal
 * gjengi kildens ord, så et slikt tall er regnet om, feillest eller funnet på.
 */
export function textsWithNumbersNotInSource(texts: readonly string[], rawSource: string): string[] {
  const source = withoutMarkup(rawSource);
  const known = new Set([
    ...digitGroups(rawSource),
    ...digitGroups(source),
    ...(source.match(COUNT_WORDS_IN_TEXT) ?? []).map((word) => String(countWordValue(word))),
  ]);
  return texts.filter((text) => digitGroups(text).some((digits) => !known.has(digits)));
}
