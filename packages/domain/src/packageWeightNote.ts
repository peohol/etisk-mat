import { z } from "zod";
import type { ClarificationGrant } from "./agentClarification";
import {
  alternatives,
  ARTICLE,
  normalizeQuantityText,
  readLeadingNumber,
  SIZE,
  UNIT,
} from "./quantityNotation";
import type { RecipeIngredient } from "./recipe";

/**
 * Notatet på en linje som har fått vekten av en vanlig norsk pakke (ADR 0184 pkt. 12). Vekten regnes ut i
 * `packageWeight`; her står bare hvordan linjen merkes, så den kan kjennes igjen.
 */

/** Beholdere en vare selges i. «Glass» er ikke med: det kan like gjerne være et drikkeglass. */
const PACKAGE_UNITS: ReadonlySet<string> = new Set([
  "pakke",
  "boks",
  "pose",
  "kartong",
  "beger",
  "flaske",
  "tube",
]);

/**
 * Andre hele salgsenheter («1 bunt», «1 brød»), med ordene kildene bruker (ADR 0184 pkt. 14). «Potte» er
 * ikke med, fordi vekten av en potteplante også er jord og potte.
 */
const WHOLE_ITEM_WORDS = {
  bunt: ["bunch", "bunches", "bunt", "bunter"],
  brød: ["loaf", "loaves", "baguette", "baguettes", "brød"],
  eske: ["box", "boxes", "punnet", "punnets", "eske", "esker"],
  kurv: ["basket", "baskets", "punnet", "punnets", "kurv", "kurver"],
  nett: ["net", "nets", "nett"],
} satisfies Record<string, string[]>;

export const WholeItemUnit = z.enum(
  Object.keys(WHOLE_ITEM_WORDS) as [WholeItemUnit, ...WholeItemUnit[]],
);
export type WholeItemUnit = keyof typeof WHOLE_ITEM_WORDS;

/** Regelen som må gi lov til å hente vekten av enheten fra butikkvaren, eller `null` når ingen kan det. */
export function packageWeightGrant(
  countedUnit: string | null | undefined,
): Extract<ClarificationGrant, "package_weight" | "whole_item_weight"> | null {
  if (typeof countedUnit !== "string") return null;
  if (PACKAGE_UNITS.has(countedUnit)) return "package_weight";
  return WholeItemUnit.safeParse(countedUnit).success ? "whole_item_weight" : null;
}

export const isPackageUnit = (countedUnit: string | null | undefined): countedUnit is string =>
  packageWeightGrant(countedUnit) !== null;

/** Ord som kan stå mellom antallet og enheten uten å endre hva som telles («2 crusty baguettes»). */
const DESCRIPTION = `(?:${SIZE}|(?:${alternatives([
  ...["medium", "big", "thin", "long", "fresh", "good", "crusty", "rustic", "day-old", "sourdough"],
  ...["french", "italian", "white", "whole-wheat", "wholegrain"],
  ...["middels", "tynn", "lang", "lange", "fersk", "ferskt", "ferske", "god", "godt", "gode"],
  ...["fransk", "franske", "italiensk", "italienske", "grov", "grovt", "grove", "lyst", "lyse"],
])})\\s+)`;
/** En del av varen rett etter enheten betyr at delene telles («2 baguette slices»). */
const PART = `(?:${UNIT}|(?:${alternatives([
  ...["piece", "pieces", "half", "halves", "quarters", "cube", "cubes", "chunk", "chunks"],
  ...["crumb", "crumbs", "crouton", "croutons", "end", "ends", "round", "rounds"],
  ...["bit", "biter", "stykke", "stykker", "terning", "terninger", "smuler", "ender"],
])})(?!\\p{L}))`;

const LEADING_ARTICLE = new RegExp(`^\\s*${ARTICLE}\\s+`, "iu");

/**
 * Sier kildeteksten at `count` teller hele salgsenheter («1 loaf of Italian bread, sliced» → 1 «brød»)?
 * Antallet må stå først i teksten med enheten rett etter. Skiver, biter, «cup» og ukjente ord mellom dem
 * gir nei: da teller antallet noe annet enn hele varer.
 */
export function wholeItemsCountedInText(
  countedUnit: WholeItemUnit,
  count: number,
  texts: readonly string[],
): boolean {
  const words = alternatives(WHOLE_ITEM_WORDS[countedUnit]);
  const unitFirst = new RegExp(
    `^\\s*(?:${DESCRIPTION})*(?:${words})(?!\\p{L}|[\\s-]+${PART})`,
    "iu",
  );
  return texts.some((text) => {
    const normalized = normalizeQuantityText(text).replace(LEADING_ARTICLE, "1 ");
    const counted = readLeadingNumber(normalized);
    return counted?.value === count && unitFirst.test(counted.rest);
  });
}

/** Ordene kildene bruker om enheten et antall teller, når den ikke er hele stykker av ingrediensen. */
const COUNTED_UNIT_WORDS: Record<string, readonly string[]> = {
  ...WHOLE_ITEM_WORDS,
  fedd: ["clove", "cloves", "fedd"],
  skive: ["slice", "slices", "skive", "skiver"],
  båt: ["wedge", "wedges", "båt", "båter"],
  stilk: ["stalk", "stalks", "stilk", "stilker"],
  bukett: ["floret", "florets", "bukett", "buketter"],
  blad: ["leaf", "leaves", "blad", "blader"],
  filet: ["fillet", "fillets", "filet", "filets", "fileter"],
  kvist: ["sprig", "sprigs", "kvist", "kvister"],
  pakke: ["package", "packages", "packet", "packets", "pack", "packs", "pakke", "pakker"],
  boks: ["can", "cans", "tin", "tins", "boks", "bokser"],
  pose: ["bag", "bags", "pose", "poser"],
  flaske: ["bottle", "bottles", "flaske", "flasker"],
  beger: ["tub", "tubs", "beger"],
  glass: ["jar", "jars", "glass", "glasses"],
};
/** Deler uten en enhet vi kjenner vekten av. */
const OTHER_PARTS = [
  ...["stick", "sticks", "piece", "pieces", "half", "halves", "quarters", "cube", "cubes"],
  ...["chunk", "chunks", "round", "rounds", "bit", "biter", "terning", "terninger"],
  ...["handful", "handfuls", "neve", "never", "håndfull"],
];
/**
 * Inntil tre ord kan stå foran enheten («2 large garlic cloves»), men ikke et bindeord («2 løk i skiver») eller et helt
 * hode («1 head broccoli florets»).
 */
const COUNTED_UNIT = new RegExp(
  "^\\s*(?:(?!(?:in|into|cut|with|and|or|of|to|i|med|og|eller|av|til|heads?|hoder?)\\s)\\p{L}[\\p{L}-]*\\s+){0,3}?" +
    `(${alternatives([...Object.values(COUNTED_UNIT_WORDS).flat(), ...OTHER_PARTS])})(?!\\p{L})`,
  "iu",
);

/**
 * Enhetene et antall kan telle, lest av teksten rett etter tallet: «cloves of garlic» gir `["fedd"]`.
 * En del vi ikke kjenner («pieces of ginger») gir en tom liste, og hele stykker («large onions») `null`.
 */
export function countedUnitsAfterNumber(rest: string): string[] | null {
  const word = COUNTED_UNIT.exec(rest)?.[1]?.toLowerCase();
  if (word === undefined) return null;
  return Object.entries(COUNTED_UNIT_WORDS).flatMap(([unit, words]) =>
    words.includes(word) ? [unit] : [],
  );
}

/** Hva vekten gjelder: hele innholdet, avrent vekt, eller bare det som spises av en hel vare. */
export type PackageWeightKind = "contents" | "drained" | "edible";

const KIND_SUFFIX: Record<PackageWeightKind, string> = {
  contents: "",
  drained: " avrent",
  edible: " spiselig vekt",
};

const packageNoteStart = (countedUnit: string, grams: number): string =>
  `vanlig norsk ${countedUnit}, ${grams} g`;

/** Notatet leseren ser på linjen («vanlig norsk pakke, 450 g»), foran notatet linjen hadde. */
export function packageWeightNote(
  countedUnit: string,
  weight: { grams: number; kind: PackageWeightKind },
  existingNote: string | null | undefined,
): string {
  const own = `${packageNoteStart(countedUnit, weight.grams)}${KIND_SUFFIX[weight.kind]}`;
  return existingNote ? `${own}; ${existingNote}` : own;
}

/**
 * Det pakkevekten avhenger av. Er alt dette likt, er det det samme spørsmålet som er besvart. Tilstanden er
 * modellens lesing av kildelinjen, og «fersk» er det samme som at ingenting er sagt.
 */
const packageQuestion = (line: RecipeIngredient): string =>
  JSON.stringify([
    line.ingredientId,
    line.displayQuantity,
    line.displayUnit,
    line.countedUnit,
    line.condition === "fersk" ? null : (line.condition ?? null),
    line.sourceLines,
  ]);

/**
 * Linjene etter at kilden er lest på nytt, med pakkevekten som alt er godkjent for nøyaktig den samme linjen
 * (ADR 20261226-n31x, tillegg, #985). Kildelinjen må være ordrett den samme og stå bare én gang i begge
 * versjonene, og ingrediensen, antallet, enheten og tilstanden må være like. En vekt linjen alt har, røres ikke.
 */
export function withDecidedPackageWeights(
  ingredients: readonly RecipeIngredient[],
  previous: readonly RecipeIngredient[],
): RecipeIngredient[] {
  const only = (lines: readonly RecipeIngredient[], question: string) => {
    const [first, second] = lines.filter((line) => packageQuestion(line) === question);
    return second === undefined ? first : undefined;
  };
  return ingredients.map((line) => {
    if (line.canonicalQuantity !== undefined || !line.sourceLines?.length) return line;
    const question = packageQuestion(line);
    const decided = only(ingredients, question) && only(previous, question);
    if (!decided?.note || !hasPackageWeightNote(decided)) return line;
    const [weight] = decided.note.split("; ");
    const { canonicalQuantity, canonicalUnit } = decided;
    return {
      ...line,
      canonicalQuantity,
      canonicalUnit,
      note: line.note ? `${weight}; ${line.note}` : weight,
    };
  });
}

/** Er linjens vekt satt som en vanlig norsk pakke? Da sier notatet det, med samme vekt per pakke. */
export function hasPackageWeightNote(line: RecipeIngredient): boolean {
  const { countedUnit, canonicalQuantity, canonicalUnit, displayQuantity, note } = line;
  if (!isPackageUnit(countedUnit) || canonicalUnit !== "g" || !canonicalQuantity) return false;
  if (!displayQuantity || !note) return false;
  const start = packageNoteStart(countedUnit, Math.round(canonicalQuantity / displayQuantity));
  return note.startsWith(start);
}
