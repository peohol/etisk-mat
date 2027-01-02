import {
  fractionText,
  lookupUnit,
  normalizeQuantityText,
  NUMBER,
  RANGE_LINK,
  readLeadingNumber,
  SINGLE,
} from "../quantityNotation";
import type { DisplayUnit } from "../units";
import { COUNTED_UNITS, countedUnitOf, countedUnitText } from "./countedUnits";
import { nearestPracticalAmount, type PracticalQuantity } from "./engine";
import type { QuantityLine } from "./line";

/**
 * Mengder skrevet i notater og steg: «eller 2 små italienske auberginer», «kok opp 1,5 liter vann» (#998). Teksten i
 * oppskriften beholdes. Her får hvert tall ett av tre svar, og de som avhenger av porsjonene, regnes om når teksten
 * vises. Et tall ingen regel kjenner, er `unknown`: da står teksten urørt, og testen over alle oppskriftene stopper.
 */
export type TextAmountRole =
  /** Regnes om med porsjonene. */
  | "scales"
  /** Er mengden på en ingredienslinje, og viser det linjen viser. */
  | "line"
  /** Antall pakninger. Regnes fra mengden på linjen når retten skaleres, så teksten viser det ikke da. */
  | "pack"
  /** Tid, størrelse, forhold og mengde per stykk eller person. */
  | "fixed"
  | "unknown";

export interface TextAmount {
  start: number;
  /** Slutten på tallet og enheten. */
  end: number;
  /** Teksten fra tallet og ut enheten: «1,5 liter». */
  text: string;
  value: number;
  /** Nedre verdi når teksten oppgir et intervall. */
  valueMin?: number;
  /** Enheten slik den står. */
  unitText?: string;
  /** Hvor fullt målet er, slik det står foran enheten: «toppede» i «2 toppede ss». */
  fillText?: string;
  role: TextAmountRole;
  /** Linjen tallet følger. */
  lineIndex?: number;
}

export interface TextAmountContext {
  lines: readonly QuantityLine[];
  /** Linjen notatet står på. Utelatt for et steg. */
  ownLine?: number;
  /** Linjene steget bruker. De går foran de andre når samme mengde står på flere. */
  stepLines?: readonly number[];
  /** Navnet på hver linje. Avgjør hvilken linje et tall hører til når flere har samme mengde. */
  names?: readonly string[];
  /** Utdrag der tallene står fast, fra `data/quantities/recipes.json`. */
  fixedAmounts?: readonly string[] | undefined;
}

const AMOUNT = new RegExp(NUMBER, "gu");
const RANGE = new RegExp(`^(${SINGLE})\\s*${RANGE_LINK}\\s*(${SINGLE})$`, "u");
const PACK_WORD =
  /^(?:boks(?:er)?|pakker?|poser?|kartong(?:er)?|begre?|flasker?|tuber?|bunt(?:er)?|esker?|kurver?|nett)(?!\p{L})/iu;
/** Tid, temperatur, størrelse, andel og energi. */
const NOT_AN_AMOUNT =
  /^\s*(?:cm|mm|centimeter|millimeter|min(?:utt(?:er|ene)?)?|sek(?:und(?:er)?)?|timer?|døgn|dager?|uker?|°|grader|%|prosent|[×x]|kcal|watt|w|ganger?|omganger?|runder?|lag|sider?)(?!\p{L})|^\s*[°%×]/iu;
const ABOUT = String.raw`(?:(?:minst|omtrent|ca\.?|cirka|rundt|drøyt|knapt)\s*)?$`;
/** «25 × 35 cm», «à 400 g», «steg 3», og størrelsen på utstyr og emner: «saktekoker på 3,5 liter», «boller på 1 ss». */
const FIXED_BEFORE = new RegExp(
  String.raw`(?:[×x]|(?<!\p{L})(?:à|steg|trinn|nivå)|(?:koker|gryt|kjel|pann|form|boll|skål|mugg|kann|glass|boks|kul|kak|emn|bit|skiv|stykk|terning)(?:e|a|en|er|ene|et)?\s+på)\s*${ABOUT}`,
  "iu",
);
/** «Hell over 5 dl kokende vann», «spe på 2 ss kokevann», «ta vare på 1 dl av kokevannet», «i minst 3 liter vann». */
const POURED_BEFORE = new RegExp(
  String.raw`(?<!\p{L})(?:over|minst|(?:hell|spe|slå|ha|øs|tøm|fyll|dryss|drypp|skvett|ta|legg|smør|bre|strø|fordel)\s+(?:\p{L}+\s+)?på)\s*${ABOUT}`,
  "iu",
);
/** Et tall etter disse ordene kan være både en mengde og en størrelse. */
const UNCLEAR_BEFORE = new RegExp(String.raw`(?<!\p{L})(?:på|over|minst)\s*${ABOUT}`, "iu");
/** «Skjær i omtrent 5 skiver» er en deling. «Kok i 1,5 liter vann» er en mengde. */
const DIVIDED_INTO = /(?<!\p{L})i\s+(?:(?:omtrent|ca\.?|cirka)\s*)?$/iu;
/** Mengden gjelder ett stykke, én person eller én skål. */
const PER_ITEM = /(?<!\p{L})(?:per|pr\.?|hver|hvert)(?!\p{L})/iu;
/**
 * «1 ss eddik per 2 dl vann» og «1 ss per dl» er blandingsforhold: tallene står fast, ellers endrer porsjonstallet
 * hvor sterk blandingen blir.
 */
const PER = String.raw`(?<!\p{L})(?:per|pr\.?|hver|hvert)\s+(?:(?:omtrent|ca\.?|cirka)\s*)?`;
const RATIO_BEFORE = new RegExp(`${PER}$`, "iu");
const RATIO_TAIL = String.raw`[^.;,\p{N}]*?${PER}(?:${SINGLE}|(?:[dm]?l|liter|k?g|[st]s)(?!\p{L}))`;
const RATIO_AFTER = new RegExp(`^${RATIO_TAIL}`, "iu");
/** «2 dl vann med 1 ss eddik per 2 dl»: forholdet gjelder skjeen, ikke de første desiliterne. */
const LATER_RATIO = new RegExp(`(?:${SINGLE})${RATIO_TAIL}.*$`, "iu");
/** «¾ av tomatens vekt», «halvparten av …». */
const SHARE_OF = /^\s*(?:av|of)\s/iu;
const PACK_CONTENT = /vanlig norsk[t]? \p{L}+,\s*$/iu;
/** Ord foran et antall som sier at det er en mengde: «eller 2», «start med 3», «saft av ½ lime». */
const AMOUNT_BEFORE =
  /(?<!\p{L})(?:eller|og|med|av|begynn|start|til|ta|bruk|vei opp|mål opp|klipp|ca\.?|omtrent)\s*$/iu;
/** Notatet sier hvor stor del av varen antallet er: «halvt hode». */
const PART_OF_ITEM = /^(halvt?|halv|helt?|hel)\s+(hode|brød|knoll|bunt)$/iu;

/** Hvor fullt et mål er, i entall og flertall: «1 toppet ss», «2 toppede ss». */
const MEASURE_FILLS = [
  ["toppet", "toppede"],
  ["strøken", "strøkne"],
  ["struken", "strukne"],
  ["full", "fulle"],
  ["god", "gode"],
  ["knapp", "knappe"],
] as const;
const FILLED_MEASURE = new RegExp(
  String.raw`^\s*(${MEASURE_FILLS.flat().join("|")})\s+(\p{L}+)`,
  "iu",
);
const fillTextFor = (fillText: string, quantity: number): string => {
  const forms = MEASURE_FILLS.find((fill) => fill.some((form) => form === fillText.toLowerCase()));
  return forms?.[quantity > 1 ? 1 : 0] ?? fillText;
};
const isMeasure = (unit: DisplayUnit | undefined): boolean =>
  unit === "ml" || unit === "ts" || unit === "ss";

const numberOf = (text: string): number | undefined => {
  const read = readLeadingNumber(normalizeQuantityText(text));
  return read && read.rest.trim() === "" ? read.value : undefined;
};

interface Measured {
  unit: DisplayUnit;
  /** Så mange av `unit` det er i én av enhetene i teksten: 1 liter er 1000 ml. */
  factor: number;
  /** Delen som telles, i entall: «skive» for «skiver». */
  countedUnit?: string;
}

function measureOf(unitText: string | undefined): Measured {
  const unit = unitText?.toLowerCase();
  if (unit === "ts" || unit === "ss") return { unit, factor: 1 };
  const known = unit === undefined ? undefined : lookupUnit(unit);
  if (known) return { unit: known.unit, factor: known.factor };
  const countedUnit = unit === "stk" ? undefined : countedUnitOf(unit);
  return { unit: "stk", factor: 1, ...(countedUnit === undefined ? {} : { countedUnit }) };
}

const same = (a: number | undefined, b: number | undefined): boolean =>
  a === b || (a !== undefined && b !== undefined && Math.abs(a - b) < 0.011 * Math.max(a, b));

/** Er mengden i teksten den samme som linjens egen? */
function isLineAmount(
  line: QuantityLine | undefined,
  { unit, factor, countedUnit }: Measured,
  value: number,
  valueMin: number | undefined,
): boolean {
  if (line?.displayQuantity === undefined || line.displayUnit !== unit) return false;
  if (line.countedUnit !== countedUnit) return false;
  return (
    same(value * factor, line.displayQuantity) &&
    (valueMin === undefined || same(valueMin * factor, line.displayQuantityMin))
  );
}

/** Leddet tallet står i, frem til neste punktum, semikolon eller komma. */
const clauseAfter = (text: string): string =>
  /^(?:[^.;,]|(?<=\d)[.,](?=\d))*/u.exec(text)?.[0] ?? "";

function isInside(text: string, start: number, end: number, excerpts: readonly string[]): boolean {
  return excerpts.some((excerpt) => {
    for (let at = text.indexOf(excerpt); at >= 0; at = text.indexOf(excerpt, at + 1)) {
      if (at <= start && end <= at + excerpt.length) return true;
    }
    return false;
  });
}

/** Skillet mellom to ting i en oppramsing. */
const NEXT_ITEM = /[,.;)]|(?<!\p{L})(?:og|eller)(?!\p{L})/iu;

/**
 * Linjen tallet hører til, når flere har samme mengde: den som er nevnt nærmest. «Havsalt (1 ss) og pepper (1 ss)» er
 * to linjer. Ord flere av linjene har («malt»), skiller dem ikke. Uten navn i teksten gjelder den første.
 */
function closestLine(
  candidates: readonly number[],
  names: readonly string[],
  text: string,
  start: number,
  end: number,
): number | undefined {
  if (candidates.length < 2) return candidates[0];
  const wordsOf = (words: string) => words.toLowerCase().match(/\p{L}{3,}/gu) ?? [];
  const candidateWords = candidates.map((index) => new Set(wordsOf(names[index] ?? "")));
  const mentions = [...text.toLowerCase().matchAll(/\p{L}{3,}/gu)];
  const distances = candidateWords.map((own, position) =>
    mentions
      // «Pepperen» er pepper.
      .filter(([mention]) =>
        [...own].some(
          (word) =>
            mention.startsWith(word) &&
            !candidateWords.some((other, index) => index !== position && other.has(word)),
        ),
      )
      .reduce((nearest, { 0: mention, index }) => {
        const isAfter = index >= end;
        const between = isAfter
          ? text.slice(end, index)
          : text.slice(index + mention.length, start);
        // «1 ts malt pepper og 1 ts malt kanel»: det siste tallet står nærmest pepperen, men hører til kanelen.
        const distance = between.length + (NEXT_ITEM.test(between) ? text.length : 0);
        return Math.min(nearest, distance);
      }, Number.POSITIVE_INFINITY),
  );
  return candidates[distances.indexOf(Math.min(...distances))];
}

/** Hvert tall i teksten, og om det skal følge porsjonene. Ren funksjon. */
export function findTextAmounts(text: string, context: TextAmountContext): TextAmount[] {
  const { lines, ownLine, stepLines = [], names = [], fixedAmounts = [] } = context;
  return [...text.matchAll(AMOUNT)].map((match): TextAmount => {
    const start = match.index;
    const before = text.slice(0, start);
    const afterNumber = text.slice(start + match[0].length);
    const range = RANGE.exec(match[0]);
    const value = numberOf(range?.[2] ?? match[0]) ?? Number.NaN;
    const valueMin = range ? numberOf(range[1]!) : undefined;
    // «2 toppede ss» er to skjeer. «2 gode tomater» er ikke et mål, og leses som før.
    const filled = FILLED_MEASURE.exec(afterNumber);
    const fillText = isMeasure(lookupUnit(filled?.[2] ?? "")?.unit) ? filled?.[1] : undefined;
    const word =
      fillText === undefined
        ? /^\s*(\p{L}+)/u.exec(afterNumber)
        : /^\s*\p{L}+\s+(\p{L}+)/u.exec(afterNumber);
    const isUnit =
      word !== null &&
      (lookupUnit(word[1]!) !== undefined ||
        /^(?:stk|fedd)$/iu.test(word[1]!) ||
        // «4 skiver» er bare en enhet når en linje telles i skiver. Ellers kan det være noe man lager.
        (!PACK_WORD.test(word[1]!) &&
          lines.some(({ countedUnit }) => countedUnit === countedUnitOf(word[1]))));
    const end = start + match[0].length + (isUnit ? word[0].length : 0);
    const unitText = isUnit ? word[1] : undefined;
    const amount = {
      start,
      end,
      text: text.slice(start, end),
      value,
      ...(valueMin === undefined ? {} : { valueMin }),
      ...(unitText === undefined ? {} : { unitText }),
      ...(fillText === undefined ? {} : { fillText }),
    };
    const role = (kind: TextAmountRole, lineIndex?: number): TextAmount => ({
      ...amount,
      role: kind,
      ...(lineIndex === undefined ? {} : { lineIndex }),
    });

    if (isInside(text, start, end, fixedAmounts)) return role("fixed");
    if (!Number.isFinite(value)) return role("unknown");
    if (NOT_AN_AMOUNT.test(afterNumber) || PACK_CONTENT.test(before)) return role("fixed");
    // Før linjene: «per 2 dl» er et forhold også når linjen selv er 2 dl.
    if (RATIO_BEFORE.test(before) || RATIO_AFTER.test(afterNumber)) return role("fixed");

    const measure = measureOf(unitText);
    const matches = (index: number) => isLineAmount(lines[index], measure, value, valueMin);
    // «til sammen 200 g» og «4 ss» alene i et ledd er linjens egen mengde i et annet mål.
    if (ownLine !== undefined) {
      const segment = (/[^;]*$/u.exec(before)?.[0] ?? "").trim();
      const rest = /^[^;]*/u.exec(text.slice(end))![0].trim();
      const isWholeSegment = /^(?:til sammen)?$/u.test(segment) && /^(?:til sammen)?$/u.test(rest);
      if (unitText !== undefined && (isWholeSegment || matches(ownLine)))
        return role("line", ownLine);
      if (segment === "" && PACK_WORD.test(afterNumber.trimStart())) {
        const pack = /^\s*\p{L}+/u.exec(afterNumber)![0];
        return { ...role("pack", ownLine), end: start + match[0].length + pack.length };
      }
    }
    if (PER_ITEM.test(clauseAfter(afterNumber).replace(LATER_RATIO, ""))) return role("fixed");
    // «1 ts av dillblandingen» er en mengde. «¾ av tomatens vekt» er et forhold.
    if (unitText === undefined && SHARE_OF.test(afterNumber)) return role("fixed");
    if (ownLine === undefined && unitText !== undefined) {
      const ofTheStep = [...new Set(stepLines)].filter(matches);
      const candidates = ofTheStep.length > 0 ? ofTheStep : [...lines.keys()].filter(matches);
      const index = closestLine(candidates, names, text, start, end);
      if (index !== undefined) return role("line", index);
    }
    if (FIXED_BEFORE.test(before) || (measure.unit === "stk" && DIVIDED_INTO.test(before)))
      return role("fixed");
    if (UNCLEAR_BEFORE.test(before))
      return role(unitText !== undefined && POURED_BEFORE.test(before) ? "scales" : "unknown");
    if (unitText !== undefined) return role("scales");
    return AMOUNT_BEFORE.test(before) ||
      /^\s*(?:ark|stykker|porsjoner)(?!\p{L})/iu.test(afterNumber)
      ? role("scales")
      : role("unknown");
  });
}

const ANY_COUNTED_LINE = COUNTED_UNITS.map((countedUnit) => ({ countedUnit }));

/**
 * Tallene i en ny tekst der vi ikke kan vite om de skal følge porsjonene. Brukes når teksten skrives, så den kan rettes
 * med en gang. Testen over alle oppskriftene gjør det samme med ingredienslinjene som kontekst.
 */
export const unclearTextAmounts = (text: string): string[] =>
  findTextAmounts(text, { lines: ANY_COUNTED_LINE })
    .filter(({ role }) => role === "unknown")
    .map((amount) => amount.text);

/** Tallet slik det skrives i løpende tekst: «1½», «0,5», «250». */
export function quantityNumberText(
  quantity: number,
  unit: DisplayUnit | "liter" | "kg" | "dl",
): string {
  const usesFraction = unit === "ts" || unit === "ss" || unit === "stk";
  return (
    (usesFraction ? fractionText(quantity) : undefined) ??
    String(Number(quantity.toPrecision(4))).replace(".", ",")
  );
}

/** Flertall til entall for det som telles i teksten: «2 små auberginer» → «1 liten aubergine». */
function inSingular(words: string): string {
  return words
    .replace(/(?<!\p{L})små(?!\p{L})/u, "liten")
    .replace(/(?<!\p{L})store(?!\p{L})/u, "stor")
    .replace(/(\p{L}{3,}sk)e(?!\p{L})/u, "$1")
    .replace(/(\p{L}*(?:chili))er(?!\p{L})/u, "$1")
    .replace(/(\p{L}{3,}(?:gin|rot))er(?!\p{L})/u, (_, stem: string) =>
      stem.endsWith("gin") ? `${stem}e` : stem,
    );
}

export interface TextScaling {
  /** Ønsket mengde mat delt på oppskriftens egen. */
  scale: number;
  /** De valgte mengdene, i samme rekkefølge som linjene. `null` for linjer uten mengde. */
  quantities: readonly (PracticalQuantity | null)[];
}

const BIG_UNITS = ["liter", "l", "dl", "kg"] as const;

/** Mengden i teksten ved valgt porsjonstall, med enheten. */
function amountTextFor(
  amount: TextAmount,
  { scale, quantities }: TextScaling,
  ownFactor: number,
): string {
  const { value, valueMin, unitText, fillText, role, lineIndex } = amount;
  const chosen = lineIndex === undefined ? null : (quantities[lineIndex] ?? null);
  const { unit, factor, countedUnit } = measureOf(unitText);
  const labelFor = (quantity: number) => {
    if (unitText === undefined) return "";
    const fill = fillText === undefined ? "" : ` ${fillTextFor(fillText, quantity / factor)}`;
    return `${fill} ${countedUnitText(countedUnit, quantity) ?? unitText}`;
  };
  if (
    role === "line" &&
    chosen &&
    chosen.countedUnit === countedUnit &&
    // «2 toppede ss» ved siden av «30 ml» sier noe linjen ikke sier, og beholder derfor målet sitt.
    (chosen.unit === unit || (fillText === undefined && isMeasure(chosen.unit) && isMeasure(unit)))
  ) {
    const sameUnit = chosen.unit === unit;
    const convert = (quantity: number) =>
      quantityNumberText(
        sameUnit ? quantity / factor : quantity,
        sameUnit ? displayUnitFor(unitText, unit) : chosen.unit,
      );
    const low = valueMin === undefined ? undefined : chosen.quantityMin;
    return `${low === undefined ? "" : `${convert(low)}–`}${convert(chosen.quantity)}${sameUnit ? labelFor(chosen.quantity) : ` ${chosen.unit}`}`;
  }
  const lineFactor = role === "line" ? (chosen?.factor ?? 1) : ownFactor;
  const scaled = (quantity: number) => {
    const near = nearestPracticalAmount(quantity * factor * scale * lineFactor, unit);
    // «3 ss» blir «90 ml» først når det er mye. Teksten beholder enheten sin når den kan.
    const inTextUnit = near.unit === unit;
    return {
      number: quantityNumberText(
        inTextUnit ? near.quantity / factor : near.quantity,
        inTextUnit ? displayUnitFor(unitText, unit) : near.unit,
      ),
      label: inTextUnit ? labelFor(near.quantity) : ` ${near.unit}`,
    };
  };
  const high = scaled(value);
  const low = valueMin === undefined ? undefined : scaled(valueMin);
  if (low === undefined || (low.number === high.number && low.label === high.label))
    return `${high.number}${high.label}`;
  return low.label === high.label
    ? `${low.number}–${high.number}${high.label}`
    : `${low.number}${low.label}–${high.number}${high.label}`;
}

const displayUnitFor = (
  unitText: string | undefined,
  unit: DisplayUnit,
): DisplayUnit | "liter" | "kg" | "dl" => {
  const big = BIG_UNITS.find((candidate) => candidate === unitText?.toLowerCase());
  return big === "l" ? "liter" : (big ?? unit);
};

/**
 * Teksten med mengdene for valgt porsjonstall. Uendret når ingenting er skalert. Ellers vises ikke antall pakninger:
 * «1 boks, med væsken» blir «med væsken», og linjen selv sier hvor mange bokser det er. Ren funksjon.
 */
export function scaleTextAmounts(
  text: string,
  context: TextAmountContext,
  scaling: TextScaling,
): string {
  const { ownLine } = context;
  const own = ownLine === undefined ? null : (scaling.quantities[ownLine] ?? null);
  const isOriginal = Math.abs(scaling.scale - 1) < 1e-9;
  let result = "";
  let position = 0;
  for (const amount of findTextAmounts(text, context)) {
    if (amount.start < position) continue;
    // Viser linjen selv «1 boks», skal ikke notatet si det en gang til.
    if (isOriginal && !(amount.role === "pack" && own?.pack)) continue;
    if (amount.role === "pack") {
      result += text.slice(position, amount.start);
      position = amount.end + (/^\s*[,;]?\s*/u.exec(text.slice(amount.end))?.[0].length ?? 0);
      continue;
    }
    if (amount.role !== "scales" && amount.role !== "line") continue;
    const shown = amountTextFor(amount, scaling, own?.factor ?? 1);
    result += `${text.slice(position, amount.start)}${shown}`;
    position = amount.end;
    const becameOne =
      amount.unitText === undefined && amount.value > 1 && /^(?:1|[½¼¾⅛])$/u.test(shown);
    if (becameOne) {
      const words = /^(?:\s\p{L}+){1,3}/u.exec(text.slice(position))?.[0] ?? "";
      result += inSingular(words);
      position += words.length;
    }
  }
  result += text.slice(position);
  if (own === null || isOriginal) return result.trim();
  return result
    .split("; ")
    .map((segment) => partOfItemText(segment, own.quantity))
    .join("; ")
    .trim();
}

/** «Halvt hode» ved siden av «2 stk» blir «hele hoder». */
function partOfItemText(segment: string, quantity: number): string {
  const [, , item] = PART_OF_ITEM.exec(segment.trim()) ?? [];
  if (item === undefined) return segment;
  if (quantity === 0.5) return `halvt ${item}`;
  if (quantity === 1) return `helt ${item}`;
  return quantity > 1 ? `hele ${item === "brød" ? item : `${item}r`}` : item;
}
