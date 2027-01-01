import {
  eatenFactor,
  findTextAmounts,
  practicalQuantities,
  type PracticalQuantity,
} from "@etisk-mat/domain";
import { amountText } from "@/lib/format-quantity";
import { lineNameFor, practicalLinesOf, shownQuantities } from "@/lib/practical-quantities";
import type { RecipeView } from "@/lib/recipe-data";
import { buildLineUnitCycle } from "@/lib/recipe-line-units";

/**
 * Rapporten Dev og Kunnskap bruker til å finne dårlige mengder (#998): hver linje i hver oppskrift ved åtte
 * porsjonstall, med det som bør ses på. Kjøres med `pnpm mengder:rapport`. Vises aldri for brukere.
 */
export const REPORT_SERVINGS = [1, 2, 3, 4, 5, 6, 8, 12] as const;

export type QuantityFlag =
  | "utenfor toleransen"
  | "stort avvik"
  | "tungvint mål"
  | "ikke klassifisert"
  | "mangler vekt"
  | "mindre ved flere porsjoner";

export interface ReportLine {
  recipe: string;
  servings: number;
  ingredientId: string;
  name: string;
  original: string;
  /** Regnet rett fra porsjonene, uten avrunding. */
  theoretical: string;
  shown: string;
  /** Avviket fra den nøyaktig skalerte mengden, som andel. */
  deviation: number;
  reason: PracticalQuantity["reason"];
  flags: QuantityFlag[];
}

export interface ReportRecipe {
  recipe: string;
  servings: number;
  /** Avviket for hele retten, som andel. Utelatt når vekten eller energien er ukjent. */
  mass?: number;
  energy?: number;
}

export interface QuantityReport {
  lines: ReportLine[];
  recipes: ReportRecipe[];
  texts: { recipe: string; text: string; amount: string; role: string; at6: string }[];
}

const precise = (value: number) => String(Number(value.toPrecision(4))).replace(".", ",");

function share(
  lines: ReturnType<typeof practicalLinesOf>,
  quantities: readonly (PracticalQuantity | null)[],
  measure: "mass" | "energy",
): number | undefined {
  const total = lines.reduce((sum, line) => sum + (line[measure] ?? 0), 0);
  if (!(total > 0)) return undefined;
  const chosen = lines.reduce(
    (sum, line, index) => sum + (line[measure] ?? 0) * eatenFactor(line, quantities[index]),
    0,
  );
  return chosen / total - 1;
}

export function quantityReport(
  views: readonly RecipeView[],
  servingCounts: readonly number[] = REPORT_SERVINGS,
): QuantityReport {
  const report: QuantityReport = { lines: [], recipes: [], texts: [] };
  for (const view of views) {
    const lines = practicalLinesOf(view);
    const previous = new Map<number, number>();
    for (const servings of servingCounts) {
      const scale = servings / view.servings;
      const quantities = practicalQuantities(lines, scale);
      const shown = shownQuantities(view, scale);
      report.recipes.push({
        recipe: view.title,
        servings,
        mass: share(lines, quantities, "mass"),
        energy: share(lines, quantities, "energy"),
      });
      quantities.forEach((quantity, index) => {
        const line = view.ingredients[index]!;
        if (quantity === null || lines[index]!.isFixed) return;
        const [original] = buildLineUnitCycle(line, 1);
        const [option] = shown.lines[index]!.options;
        const { tolerance, isDefault } = line.quantityRule;
        const deviation = quantity.factor - 1;
        const flags: QuantityFlag[] = [];
        if (quantity.reason === "outside_tolerance") flags.push("utenfor toleransen");
        else if (Math.abs(deviation) > 0.8 * (deviation > 0 ? tolerance.up : tolerance.down))
          flags.push("stort avvik");
        if (quantity.reason === "fine_step") flags.push("tungvint mål");
        if (isDefault) flags.push("ikke klassifisert");
        if (lines[index]!.mass === undefined) flags.push("mangler vekt");
        const amount = scale * quantity.factor;
        if (amount < (previous.get(index) ?? 0) - 1e-9) flags.push("mindre ved flere porsjoner");
        previous.set(index, amount);
        report.lines.push({
          recipe: view.title,
          servings,
          ingredientId: line.ingredientId,
          name: lineNameFor(line, option),
          original: original ? amountText(original) : "",
          theoretical: original
            ? `${precise(original.quantity * scale)} ${original.countedUnit ?? original.unit}`
            : "",
          shown: option ? amountText(option) : "",
          deviation,
          reason: quantity.reason,
          flags,
        });
      });
    }
    const six = shownQuantities(view, 6 / view.servings);
    const context = {
      lines,
      names: view.ingredients.map(({ lineName }) => lineName),
      fixedAmounts: view.fixedAmounts,
    };
    view.ingredients.forEach(({ note }, index) => {
      if (note === undefined) return;
      for (const { text, role } of findTextAmounts(note, { ...context, ownLine: index }))
        report.texts.push({
          recipe: view.title,
          text: note,
          amount: text,
          role,
          at6: six.noteOf(index) ?? "(vises ikke)",
        });
    });
    for (const step of view.instructions)
      for (const { text, role } of findTextAmounts(step, context))
        report.texts.push({
          recipe: view.title,
          text: step,
          amount: text,
          role,
          at6: six.stepText(step),
        });
  }
  return report;
}
