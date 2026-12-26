import {
  DIMENSION_UNIT,
  lookupUnit,
  normalizeQuantityText,
  NUMBER,
  numberRanges,
  PACKAGE_UNIT,
  readLeadingNumber,
  withoutNumberRanges,
  type NumberRange,
} from "./quantityNotation";
import { textStatesQuantity, withoutNonQuantities } from "./sourceQuantity";
import { ML_PER_SS, ML_PER_TS } from "./units";

/**
 * Mengder oppgitt som intervall («2–3 skiver», «1–2 tbsp»): vi regner med HØYESTE verdi (ADR 0101 pkt. 5,
 * #616). Valget tas her, av koden. Alle som leser en mengde fra kildetekst, går gjennom
 * {@link sourceQuantityRange}, så standardisering, vurdering, agent-API og CLI følger samme regel.
 */
export interface SourceQuantityRange {
  low: number;
  high: number;
  /** Teksten med høyeste verdi i stedet for intervallet: «1–2 tbsp olive oil» → «2 tbsp olive oil». */
  highText: string;
}

/** Tall som ser ut som et mengdeintervall, men er mål på biter eller råd om startmengde. */
const NOT_A_RANGE: readonly RegExp[] = [
  new RegExp(`${NUMBER}[\\s-]*${DIMENSION_UNIT}`, "giu"),
  new RegExp(
    `(?<!\\p{L})(?:start(?:ing)?|begin|begynn|start(?:er)?)\\s+(?:with|med)\\s+${NUMBER}`,
    "giu",
  ),
];
/** «½–¾ av tomatens vekt»: en andel med egen regel (ADR 0184 pkt. 9), ikke en mengde. */
const RELATIVE_REST = /^\s*(?:av|of)\s+(?:\p{L}+\s+){0,3}(?:vekt|weight|mengde|amount|volum)/iu;
/** Én pakning: et intervall ved siden av sier hva den inneholder. */
const ONE_PACKAGE = new RegExp(`(?<![\\d.,/])1\\s+${PACKAGE_UNIT}`, "giu");

/** Gram, milliliter og avledede enheter, men ikke skjeer. Disse går foran cups og oz (#616). */
function isMetric(range: NumberRange): boolean {
  const word = /^\s*(\p{L}+)/u.exec(range.rest)?.[1];
  const unit = word === undefined ? undefined : lookupUnit(word);
  return unit !== undefined && unit.factor !== ML_PER_TS && unit.factor !== ML_PER_SS;
}

/**
 * Mengdeintervallet i en kildelinje, eller `null`. Gir `null` når:
 *  - teksten også oppgir en eksakt mengde: den går foran («3 bananer (243–456 g)» er 3 stk);
 *  - intervallet ikke er en mengde: alder, tid, temperatur, mål på biter («2–3 day-old», «2–3 cm»);
 *  - det er en andel av en annen linje («½–¾ av tomatens vekt»).
 * Oppgir kilden intervallet i flere mål, brukes det metriske («¼–½ cup (50–100 ml)» er 100 ml).
 * Ren funksjon.
 */
export function sourceQuantityRange(text: string): SourceQuantityRange | null {
  let cleaned = withoutNonQuantities(normalizeQuantityText(text.trim()));
  for (const pattern of NOT_A_RANGE) cleaned = cleaned.replace(pattern, " ");
  const ranges = numberRanges(cleaned).filter((range) => !RELATIVE_REST.test(range.rest));
  if (ranges.length === 0 || !textStatesQuantity(cleaned.trimStart())) return null;
  const outsideRanges = withoutNumberRanges(cleaned).replace(ONE_PACKAGE, " ").trimStart();
  if (textStatesQuantity(outsideRanges)) return null;

  const range = ranges.find(isMetric) ?? ranges[0]!;
  const low = readLeadingNumber(range.low)?.value;
  const high = readLeadingNumber(range.high)?.value;
  if (low === undefined || high === undefined || !(low > 0 && low < high)) return null;
  return { low, high, highText: `${range.high}${range.rest}` };
}

/** Er mengden teksten oppgir, et intervall? Se {@link sourceQuantityRange}. Ren funksjon. */
export function containsQuantityRange(text: string): boolean {
  return sourceQuantityRange(text) !== null;
}

/**
 * Mengden slik leseren ser den: hele intervallet («2–3») når kilden oppgir et, ellers tallet. Blir
 * endepunktene like etter avrunding, vises ett tall. Ren funksjon.
 */
export function quantityText(
  quantity: number,
  minimum: number | undefined,
  format: (value: number) => string = String,
): string {
  const high = format(quantity);
  const low = minimum === undefined ? high : format(minimum);
  return low === high ? high : `${low}–${high}`;
}
