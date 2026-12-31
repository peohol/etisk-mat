import type { Ingredient } from "./ingredient";
import { hasUnweighedSize } from "./pieceSize";
import { INGREDIENT_LIMITS } from "./portionReference";
import { normalizeQuantityText, readLeadingNumber } from "./quantityNotation";
import type { RecipeIngredient } from "./recipe";

/**
 * Mengder som kan være grunnen til at en porsjon ser rar ut (ADR 20270101-h4x4). Tre feil porsjonsutredningen fant:
 * for mye av én råvare, gram skrevet av fra et mål i milliliter, og «liten» eller «stor» uten egen vekt. Et funn betyr
 * «se på linjen», aldri at den er feil.
 */
export type PortionLineProblemCode = "large_ingredient" | "grams_like_ml" | "size_without_weight";

export interface PortionLine {
  line: RecipeIngredient;
  ingredient: Pick<
    Ingredient,
    | "canonicalName"
    | "category"
    | "densityGramPerMl"
    | "gramPerPiece"
    | "gramPerPieceBySize"
    | "variantWeights"
  >;
  /** Spiselige gram i hele oppskriften, når massen er kjent. */
  grams?: number | undefined;
}

export interface PortionLineProblem {
  code: PortionLineProblemCode;
  message: string;
}

const ML_PER_CUP = 240;
/** Et mål i gram og ett i milliliter regnes som like når de er så nær hverandre, i begge retninger. */
const SAME_NUMBER = 0.03;
/** Varer med tetthet så nær vannets har omtrent like mange gram som milliliter. */
const LIKE_WATER = 0.1;
const CUPS = /^\s*(?:cups?|kopp(?:er)?)(?!\p{L})/iu;

/** Sier kilden «½ cup (120 g)» om noe som ikke veier det samme som vann? */
function hasGramsLikeMl({ line, ingredient }: PortionLine): boolean {
  const { densityGramPerMl } = ingredient;
  const { canonicalQuantity: grams, canonicalUnit, sourceLines = [] } = line;
  if (canonicalUnit !== "g" || !grams || !densityGramPerMl) return false;
  if (Math.abs(densityGramPerMl - 1) <= LIKE_WATER) return false;
  return sourceLines.some((source) => {
    const cups = readLeadingNumber(normalizeQuantityText(source));
    if (!cups || !CUPS.test(cups.rest)) return false;
    return Math.abs(grams / (cups.value * ML_PER_CUP) - 1) <= SAME_NUMBER;
  });
}

const whole = (value: number): string => String(Math.round(value));

export function portionLineProblems(
  lines: readonly PortionLine[],
  servings: number,
): PortionLineProblem[] {
  return lines.flatMap((entry) => {
    const { line, ingredient, grams } = entry;
    const { canonicalName: name, category } = ingredient;
    const problems: PortionLineProblem[] = [];
    const limit = INGREDIENT_LIMITS.find(({ matches }) => matches({ name, category }));
    if (limit && grams !== undefined && grams / servings > limit.grams)
      problems.push({
        code: "large_ingredient",
        message: `${name}: ${whole(grams / servings)} g per porsjon er mer enn vanlig for ${limit.label} (${limit.grams} g).`,
      });
    if (hasGramsLikeMl(entry))
      problems.push({
        code: "grams_like_ml",
        message: `${name}: kilden har like mange gram som milliliter, men varen veier ikke det samme som vann.`,
      });
    if (line.displayUnit === "stk" && !line.countedUnit && hasUnweighedSize(line, ingredient))
      problems.push({
        code: "size_without_weight",
        message: `${name}: oppskriften sier liten eller stor, men er regnet med vanlig vekt.`,
      });
    return problems;
  });
}
