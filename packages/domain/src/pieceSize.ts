import {
  alternatives,
  NUMBER,
  normalizeQuantityText,
  PACKAGE_UNIT,
  readLeadingNumber,
  SINGLE,
  UNIT,
  VAGUE_UNIT,
} from "./quantityNotation";
import {
  type GramPerPieceBySize,
  type VariantWeightFacts,
  weightFactsOfLine,
} from "./variantWeight";

/**
 * Vekten av ett helt stykke når oppskriften sier at det er stort eller lite (#918, ADR 0092). Matvaretabellen
 * har egne mål for størrelsene på noen matvarer (potet: 30, 55 og 100 g), og USDA for noen flere. Regelen står bare
 * her, og alle som regner om «stk» til gram, bruker `gramPerPieceFor`.
 */
export type PieceSize = keyof GramPerPieceBySize;

/** Tekstene om linjen som kan si hvor stort stykket er. */
export interface PieceSizeText {
  displayQuantity?: number | null;
  note?: string | null;
  sourceLines?: readonly string[];
}

const SIZE_WORDS = {
  stor: ["large", "big", "jumbo", "stor", "store", "stort"],
  liten: ["small", "liten", "lite", "lita", "små"],
  middels: ["medium", "medium-size", "medium-sized", "middels", "mellomstor", "mellomstore"],
} as const satisfies Record<PieceSize | "middels", readonly string[]>;
type StatedSize = keyof typeof SIZE_WORDS;

const ANY_SIZE = `(?:${alternatives(Object.values(SIZE_WORDS).flat())})(?!\\p{L})`;
/** Ord som kan stå foran størrelsen uten å endre hva den gjelder («2 ripe large avocados»). */
const DESCRIPTION = `(?:${alternatives([
  ...["ea.", "very", "extra", "ripe", "firm", "fresh", "whole", "peeled"],
  ...["veldig", "ekstra", "moden", "modne", "fast", "faste", "fersk", "ferske", "hel", "hele"],
])})\\s+`;
/** Deler og beholdere: størrelsen gjelder da ikke hele varen («store terninger», «1 large bag»). */
const OTHER_THING = `(?:${UNIT}|${PACKAGE_UNIT}|${VAGUE_UNIT}|(?:${alternatives([
  ...["piece", "pieces", "chunk", "chunks", "cube", "cubes", "dice", "diced", "wedge", "wedges"],
  ...["half", "halves", "quarters", "round", "rounds", "bag", "bags", "strip", "strips"],
  ...["bit", "biter", "stykke", "stykker", "terning", "terninger", "båt", "båter", "strimler"],
  ...["tern", "stav", "staver", "kube", "kuber", "ring", "ringer"],
  ...["skål", "bolle", "gryte", "panne", "bowl", "pot", "pan"],
])})(?!\\p{L}))`;
const SIZE_FIRST = new RegExp(
  `^\\s*(?:${DESCRIPTION})*(${ANY_SIZE})(?!\\s+(?:\\p{L}+\\s+)?${OTHER_THING})(?<rest>.*)$`,
  "isu",
);
/** «Små til middels», «medium-large»: størrelsen er ikke én av dem, så middels brukes. */
const BETWEEN_SIZES = new RegExp(
  `^\\s*(?:[-–—/]|(?:to|or|til|eller|og|and)(?!\\p{L}))\\s*${ANY_SIZE}`,
  "iu",
);
/** Et hode er hele varen: «1 small head of cabbage» er en liten kål. */
const HEAD_OF = /(?<!\p{L})(?:heads?|hoder?)(?:\s+of)?\s+(?=\p{L})/giu;
const LEADING_COUNT = new RegExp(`^\\s*${NUMBER}`, "u");
const EACH_NUMBER = new RegExp(SINGLE, "gu");

/** Størrelsen en frase begynner med («store bakepoteter»), eller `undefined`. */
function sizeAtStart(phrase: string): { size: StatedSize; rest: string } | undefined {
  const match = SIZE_FIRST.exec(phrase);
  const word = match?.[1]?.toLowerCase();
  if (word === undefined) return undefined;
  const rest = match?.groups?.rest ?? "";
  // «Lite» foran et annet ord betyr gjerne «i liten grad» («lite moden»).
  if (word === "lite" && rest.trim() !== "") return undefined;
  if (BETWEEN_SIZES.test(rest)) return { size: "middels", rest };
  const [size] = (Object.keys(SIZE_WORDS) as StatedSize[]).filter((key) =>
    (SIZE_WORDS[key] as readonly string[]).includes(word),
  );
  return size && { size, rest };
}

const phrasesOf = (text: string): string[] => text.split(/[,;()]/u);

function sizeInNote(note: string): StatedSize | undefined {
  for (const phrase of phrasesOf(note)) {
    const found = sizeAtStart(phrase);
    if (found) return found.size;
  }
  return undefined;
}

/**
 * Størrelsen kildelinjen oppgir: rett etter antallet («2 large potatoes») eller alene etter varen
 * («2 potatoes, large»). Nevner linjen flere antall («1 small or 2 large»), må det første være linjens.
 */
function sizeInSourceLine(
  text: string,
  displayQuantity: number | null | undefined,
): StatedSize | undefined {
  const normalized = normalizeQuantityText(text.replace(HEAD_OF, ""));
  const count = LEADING_COUNT.exec(normalized)?.[0];
  if (count === undefined) return undefined;
  const rest = normalized.slice(count.length);
  const counts = [...count.matchAll(EACH_NUMBER)].map(
    ([number]) => readLeadingNumber(number)?.value,
  );
  if (/\d/u.test(rest) && !counts.some((value) => value === displayQuantity)) return undefined;
  const [first = "", ...others] = phrasesOf(rest);
  const after = first.trim() === "" ? undefined : sizeAtStart(first);
  if (after) return after.size;
  return others.map(sizeAtStart).find((found) => found?.rest.trim() === "")?.size;
}

/**
 * Størrelsen oppskriften oppgir på stykkene. Notatet går foran, for det er det leseren ser og en redaktør kan
 * ha rettet. Ordet må gjelde selve varen, ikke bitene den deles i eller gryten den kokes i.
 */
function statedSize({ note, sourceLines, displayQuantity }: PieceSizeText): StatedSize | undefined {
  const inNote = note ? sizeInNote(note) : undefined;
  if (inNote !== undefined || sourceLines?.length !== 1) return inNote;
  return sizeInSourceLine(sourceLines[0]!, displayQuantity);
}

/** Sier oppskriften at stykkene er store eller små uten at noen kilde har vekten for den størrelsen? */
export function hasUnweighedSize(
  line: PieceSizeText,
  facts: VariantWeightFacts | null | undefined,
): boolean {
  const size = statedSize(line);
  if (!facts || size === undefined || size === "middels") return false;
  const { gramPerPiece, gramPerPieceBySize } = weightFactsOfLine(line, facts);
  return gramPerPiece !== undefined && gramPerPieceBySize?.[size] === undefined;
}

/**
 * Vekten per hele stykk for linjen: kildens mål for store eller små stykker når oppskriften sier at de er det
 * og matvaren har målet, ellers standardvekten.
 */
export function gramPerPieceFor(
  line: PieceSizeText,
  facts: VariantWeightFacts | null | undefined,
): number | undefined {
  if (!facts) return undefined;
  const { gramPerPiece, gramPerPieceBySize: bySize } = weightFactsOfLine(line, facts);
  if (bySize !== undefined) {
    const size = statedSize(line);
    const weight = size === undefined || size === "middels" ? undefined : bySize[size];
    if (weight !== undefined) return weight;
  }
  return gramPerPiece;
}
