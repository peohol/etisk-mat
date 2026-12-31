import {
  countedUnitText,
  isLiquidName,
  practicalQuantities,
  scaleTextAmounts,
  type PracticalLine,
  type PracticalQuantity,
  type TextAmountContext,
} from "@etisk-mat/domain";
import { roundDisplayQuantity } from "@/lib/format-quantity";
import type { RecipeView } from "@/lib/recipe-data";
import {
  buildLineUnitCycle,
  lineUnitKey,
  type CycleLine,
  type LineUnitOption,
} from "@/lib/recipe-line-units";

/**
 * Mengdene leseren skal måle opp, for alle flater: oppskriftssiden, matlagingsmodusen, handlelista og brukerens
 * KI-agent. Alt regnes fra oppskriftens egne mengder, og hver linje har ett tall (`factor`) som næring, miljø og pris
 * følger, uansett hvilken enhet leseren ser. Klientrygg.
 */

/** «Praktiske mengder» er standard. «Nøyaktige mengder» er regnet rett fra porsjonene, med ryddige tall. */
export type QuantityMode = "practical" | "exact";

type QuantityRecipe = Pick<RecipeView, "ingredients" | "ingredientContributions" | "fixedAmounts">;

export interface ShownLine {
  /** Målene leseren kan bytte mellom, det praktiske først. Tom når linjen ikke har mengde. */
  options: LineUnitOption[];
  /** Mengden som skal brukes, delt på oppskriftens egen. */
  scale: number;
  /** Mengden som skal brukes, delt på den nøyaktig skalerte. */
  factor: number;
}

export interface ShownQuantities {
  lines: ShownLine[];
  /** Notatet på en linje, med mengdene regnet om. Utelatt når det ikke er noe igjen å vise. */
  noteOf: (index: number) => string | undefined;
  /** En annen tekst om linjen, som hvordan vekten er regnet. */
  lineText: (index: number, text: string) => string;
  /** Teksten i et steg, med mengdene regnet om. */
  stepText: (text: string, stepLines?: readonly number[]) => string;
}

/** Linjene slik motoren trenger dem. */
export function practicalLinesOf(recipe: QuantityRecipe): PracticalLine[] {
  return recipe.ingredients.map((line, index) => {
    const contribution = recipe.ingredientContributions[index];
    const mass = line.edible?.grams ?? line.dryGrams ?? contribution?.grams;
    const energy = contribution?.nutrients.kcal;
    return {
      ...cycleLineOf(line),
      rule: line.quantityRule,
      ...(line.liquid === undefined ? {} : { liquid: line.liquid }),
      ...(line.drainedFraction === undefined ? {} : { edibleFraction: line.drainedFraction }),
      ...(mass === undefined ? {} : { mass }),
      ...(energy === undefined ? {} : { energy }),
      ...(isLiquidName(line.name) ? { isLiquid: true as const } : {}),
      // Et beregningsanslag er ikke noe man måler opp. En anslått porsjon ris er det.
      ...(line.estimateBasis !== undefined && !line.estimatedPortion
        ? { isFixed: true as const }
        : {}),
    };
  });
}

type ViewLine = RecipeView["ingredients"][number];

const cycleLineOf = (line: ViewLine): CycleLine => ({
  displayUnit: line.displayUnit,
  displayQuantity: line.displayQuantity,
  displayQuantityMin: line.displayQuantityMin,
  countedUnit: line.countedUnit,
  canonicalGrams: line.canonicalGrams,
  canonicalMl: line.canonicalMl,
  gramPerPiece: line.gramPerPiece,
  gramPerCountedUnit: line.gramPerCountedUnit,
  densityGramPerMl: line.densityGramPerMl,
  practicalMeasure: line.practicalMeasure,
  isMetricInSource: line.isMetricInSource,
});

const kindOf = ({ unit }: PracticalQuantity): LineUnitOption["kind"] =>
  unit === "stk" ? "count" : unit === "g" ? "mass" : "volume";

/** Målene for linjen med den valgte mengden først. De andre er samme fysiske mengde. */
function practicalOptions(
  line: CycleLine,
  scale: number,
  chosen: PracticalQuantity,
): LineUnitOption[] {
  const { unit, countedUnit, quantity, quantityMin, factor, pack } = chosen;
  const key = lineUnitKey(unit, countedUnit);
  const share = quantityMin === undefined ? undefined : quantityMin / quantity;
  const others = buildLineUnitCycle(line, scale * factor)
    .filter((option) => option.key !== key)
    .map(({ quantityMin: _low, isExact: _exact, ...option }) => ({
      ...option,
      ...(share === undefined ? {} : { quantityMin: option.quantity * share }),
    }));
  return [
    {
      unit,
      key,
      ...(countedUnit === undefined ? {} : { countedUnit }),
      label: countedUnitText(countedUnit, quantity) ?? unit,
      quantity,
      ...(quantityMin === undefined ? {} : { quantityMin }),
      derived: false,
      isPractical: true,
      kind: kindOf(chosen),
      ...(pack ? { pack } : {}),
    },
    ...others,
  ];
}

/** Mengdene regnet rett fra porsjonene, med samme avrunding som vises. */
function exactQuantity(line: CycleLine, scale: number): PracticalQuantity | null {
  const [option] = buildLineUnitCycle(line, scale);
  if (option === undefined || !(option.quantity > 0)) return null;
  const { unit, countedUnit, quantity: precise, quantityMin } = option;
  const quantity = roundDisplayQuantity(precise, option);
  return {
    unit,
    ...(countedUnit === undefined ? {} : { countedUnit }),
    quantity,
    ...(quantityMin === undefined
      ? {}
      : { quantityMin: roundDisplayQuantity(quantityMin, option) }),
    factor: quantity / precise,
    reason: "exact",
  };
}

/** Mengdene for hele oppskriften. `scale` er ønsket mengde mat delt på oppskriftens egen. */
export function shownQuantities(
  recipe: QuantityRecipe,
  scale: number,
  mode: QuantityMode = "practical",
): ShownQuantities {
  const lines = practicalLinesOf(recipe);
  const quantities =
    mode === "practical"
      ? practicalQuantities(lines, scale)
      : lines.map((line) => (line.isFixed ? null : exactQuantity(line, scale)));
  const context: TextAmountContext = { lines, fixedAmounts: recipe.fixedAmounts };
  const scaling = { scale, quantities };
  const lineText = (index: number, text: string) =>
    scaleTextAmounts(text, { ...context, ownLine: index }, scaling);
  return {
    lines: lines.map((line, index) => {
      const chosen = quantities[index] ?? null;
      const factor = chosen?.factor ?? 1;
      return {
        options:
          chosen && !line.isFixed
            ? practicalOptions(line, scale, chosen)
            : buildLineUnitCycle(line, scale),
        scale: scale * factor,
        factor,
      };
    }),
    noteOf: (index) => {
      const note = recipe.ingredients[index]?.note;
      return note === undefined ? undefined : lineText(index, note) || undefined;
    },
    lineText,
    stepText: (text, stepLines) => scaleTextAmounts(text, { ...context, stepLines }, scaling),
  };
}
