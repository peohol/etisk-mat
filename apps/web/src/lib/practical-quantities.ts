import {
  countedUnitText,
  isLiquidName,
  eatenFactor,
  practicalQuantities,
  scaleTextAmounts,
  type PracticalLine,
  type PracticalQuantity,
  type QuantityMode,
  type RecipeStep,
  type TextAmountContext,
} from "@etisk-mat/domain";
import { amountText, packSizeText } from "@/lib/format-quantity";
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

export type QuantityRecipe = Pick<
  RecipeView,
  "ingredients" | "ingredientContributions" | "fixedAmounts"
>;

export interface ShownLine {
  /** Målene leseren kan bytte mellom, det praktiske først. Tom når linjen ikke har mengde. */
  options: LineUnitOption[];
  /** Mengden som skal brukes, delt på oppskriftens egen. */
  scale: number;
  /** Mengden som skal brukes, delt på den nøyaktig skalerte. Pris og innkjøp følger denne. */
  factor: number;
  /** Det som spises av den, delt på det samme. Næring og miljø følger denne. */
  eatenFactor: number;
}

export interface ShownQuantities {
  lines: ShownLine[];
  /** Notatet på en linje, med mengdene regnet om. Utelatt når det ikke er noe igjen å vise. */
  noteOf: (index: number) => string | undefined;
  /** En annen tekst om linjen, som hvordan vekten er regnet. */
  lineText: (index: number, text: string) => string;
  /** Teksten i et steg, med mengdene regnet om. */
  stepText: (text: string, stepLines?: readonly number[]) => string;
  /** Strukturerte steg, med mengdene i tekst og ferdighetstegn regnet om. */
  steps: (steps: readonly RecipeStep[]) => RecipeStep[];
}

/** Linjene slik motoren trenger dem. */
export function practicalLinesOf(recipe: QuantityRecipe): PracticalLine[] {
  return recipe.ingredients.map((line, index) => {
    const contribution = recipe.ingredientContributions[index];
    const mass = contribution?.eatenGrams ?? contribution?.grams;
    const energy = contribution?.nutrients.kcal;
    return {
      ...cycleLineOf(line),
      // Pakningen gjelder tørr vare, så den kan ikke måle opp noe som er oppgitt kokt (#932).
      rule:
        line.dryGrams === undefined
          ? line.quantityRule
          : { ...line.quantityRule, packs: undefined },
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

/** Navnet som passer til målet som vises: «700 ml hakket squash», men «1½ squash, hakket». */
export const lineNameFor = (
  line: Pick<ViewLine, "displayUnit" | "lineName" | "countedName">,
  option: Pick<LineUnitOption, "unit"> | null | undefined,
): string =>
  option?.unit === "stk" && line.displayUnit !== "stk"
    ? (line.countedName ?? line.lineName)
    : line.lineName;

/** Mengdene regnet rett fra porsjonene, med så mange siffer en god kjøkkenvekt viser. */
function exactQuantity(line: CycleLine, scale: number): PracticalQuantity | null {
  const [option] = buildLineUnitCycle(line, scale);
  if (option === undefined || !(option.quantity > 0)) return null;
  const { unit, countedUnit, quantity: precise, quantityMin } = option;
  const rounded = (value: number) => Number(value.toPrecision(3));
  const quantity = rounded(precise);
  return {
    unit,
    ...(countedUnit === undefined ? {} : { countedUnit }),
    quantity,
    ...(quantityMin === undefined ? {} : { quantityMin: rounded(quantityMin) }),
    factor: quantity / precise,
    reason: "exact",
  };
}

/** Saften av en frukt som vises i skje eller milliliter fordi den ikke går opp i halve eller kvarte frukter. */
const isJuiceInSpoons = (
  { displayUnit, isLiquid }: PracticalLine,
  chosen: PracticalQuantity | null | undefined,
): boolean => isLiquid === true && displayUnit === "stk" && chosen != null && chosen.unit !== "stk";

/** Notatet uten ledd med tall. «Saft av ¼ lime» ville sagt noe annet enn «1 ss limesaft». */
const withoutAmounts = (note: string | undefined): string | undefined =>
  note
    ?.split(", ")
    .filter((part) => !/\p{N}/u.test(part))
    .join(", ") || undefined;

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
  const context: TextAmountContext = {
    lines,
    names: recipe.ingredients.map(({ lineName }) => lineName),
    fixedAmounts: recipe.fixedAmounts,
  };
  const scaling = { scale, quantities };
  const lineText = (index: number, text: string) =>
    scaleTextAmounts(text, { ...context, ownLine: index }, scaling);
  const stepText = (text: string, stepLines?: readonly number[]) =>
    scaleTextAmounts(text, { ...context, stepLines }, scaling);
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
        eatenFactor: eatenFactor(line, chosen),
      };
    }),
    noteOf: (index) => {
      const note = recipe.ingredients[index]?.note;
      const line = lines[index];
      // Skal noe som ellers telles, veies, må det kunne deles: «20 g egg, vispet».
      const form =
        mode === "practical" && line?.displayUnit === "stk" && quantities[index]?.unit === "g"
          ? line.rule.weightBelow?.form
          : undefined;
      const isSpooned = line !== undefined && isJuiceInSpoons(line, quantities[index]);
      const ownNote = isSpooned ? withoutAmounts(note) : note;
      const parts = [
        note?.includes(form ?? "") ? undefined : form,
        ownNote === undefined ? undefined : lineText(index, ownNote),
      ];
      return parts.filter(Boolean).join(", ") || undefined;
    },
    lineText,
    stepText,
    steps: (steps) =>
      steps.map((step) => {
        const stepLines = step.ingredientRefs.map((ref) => ref.recipeIngredientPosition);
        return {
          ...step,
          text: stepText(step.text, stepLines),
          ...(step.sensoryCue === undefined
            ? {}
            : { sensoryCue: stepText(step.sensoryCue, stepLines) }),
        };
      }),
  };
}

/**
 * Mengden å måle opp, som tekst: «3 stk», «3 bokser (à 400 g)». En anslått porsjon («ca. 220 g» ris) sier hvor mye man
 * trenger. Et annet beregningsanslag er ikke noe man måler opp (ADR 0054).
 */
export function measuredAmountText(
  line: RecipeView["ingredients"][number],
  { options: [option] }: ShownLine,
): string | undefined {
  if (option === undefined) return undefined;
  if (line.estimateBasis !== undefined)
    return line.estimatedPortion ? `ca. ${amountText(option)}` : undefined;
  return option.pack ? `${amountText(option)} (${packSizeText(option.pack)})` : amountText(option);
}
