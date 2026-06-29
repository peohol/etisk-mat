"use client";

import { useMemo, useState } from "react";
import {
  classifyRecipeEdit,
  recipeEditFeedback,
  type DisplayUnit,
  type RecipeEditChange,
  type RecipeEditContext,
} from "@etisk-mat/domain";
import { applyRecipeEdits } from "./actions";

/** Én redigerbar ingredienslinje, slik server-siden gir den til editoren. */
export interface EditorLine {
  position: number;
  ingredientId: string;
  name: string;
  displayQuantity?: number;
  displayUnit?: DisplayUnit;
  unspecifiedQuantity: boolean;
  /** Brukes linja i et tilberedningssteg? (Fjerning ⇒ krever agentgjennomgang.) */
  usedInStep: boolean;
}

const DISPLAY_UNITS: DisplayUnit[] = ["g", "ml", "ts", "ss", "stk"];

interface LineState {
  quantity: string;
  unit: DisplayUnit;
  removed: boolean;
}

/** Interaktiv redigering av en oppskrifts mengder/enheter + fjerning (ADR 0132, slice 4a). */
export function RecipeEditor({
  recipeId,
  slug,
  lines,
}: {
  recipeId: string;
  slug: string;
  lines: EditorLine[];
}) {
  const [state, setState] = useState<Record<number, LineState>>(() =>
    Object.fromEntries(
      lines.map((line) => [
        line.position,
        {
          quantity: line.displayQuantity !== undefined ? String(line.displayQuantity) : "",
          unit: line.displayUnit ?? "g",
          removed: false,
        },
      ]),
    ),
  );

  const update = (position: number, patch: Partial<LineState>) =>
    setState((prev) => {
      const current = prev[position] ?? { quantity: "", unit: "g" as DisplayUnit, removed: false };
      return { ...prev, [position]: { ...current, ...patch } };
    });

  // Live-klassifisering: bygg endringene fra tilstanden og avgjør spor (samme kjerne som server-siden).
  const { feedback, hasChanges } = useMemo(() => {
    const changes: RecipeEditChange[] = [];
    for (const line of lines) {
      const ls = state[line.position];
      if (!ls) continue;
      if (ls.removed) {
        changes.push({ type: "remove_ingredient", linePosition: line.position });
        continue;
      }
      const qty = Number(ls.quantity.replace(",", "."));
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const changed = line.displayQuantity !== qty || line.displayUnit !== ls.unit;
      if (changed) {
        changes.push({
          type: "set_quantity",
          linePosition: line.position,
          displayQuantity: qty,
          displayUnit: ls.unit,
        });
      }
    }
    const lineById = new Map(lines.map((line) => [line.position, line]));
    const ctx: RecipeEditContext = {
      isKnownIngredient: () => true,
      isUnitUsable: () => true,
      lineIngredientId: (pos) => lineById.get(pos)?.ingredientId,
      isLineUsedInStep: (pos) => lineById.get(pos)?.usedInStep ?? false,
    };
    return { feedback: recipeEditFeedback(classifyRecipeEdit(changes, ctx)), hasChanges: changes.length > 0 };
  }, [state, lines]);

  return (
    <form action={applyRecipeEdits} className="mt-6 space-y-4">
      <input type="hidden" name="recipeId" value={recipeId} />
      <input type="hidden" name="slug" value={slug} />

      <ul className="space-y-2">
        {lines.map((line) => {
          const ls = state[line.position];
          if (!ls) return null;
          return (
            <li
              key={line.position}
              className={`flex flex-wrap items-center gap-3 rounded-lg border p-3 ${
                ls.removed ? "border-red-200 bg-red-50 opacity-70" : "border-gray-200"
              }`}
            >
              <span className="min-w-[10rem] flex-1 font-medium text-gray-900">{line.name}</span>
              <input
                type="number"
                name={`qty_${line.position}`}
                step="any"
                min="0"
                value={ls.quantity}
                disabled={ls.removed}
                onChange={(event) => update(line.position, { quantity: event.target.value })}
                placeholder={line.unspecifiedQuantity ? "etter smak" : "Mengde"}
                className="w-24 rounded border border-gray-300 px-2 py-1 text-sm disabled:bg-gray-100"
              />
              <select
                name={`unit_${line.position}`}
                value={ls.unit}
                disabled={ls.removed}
                onChange={(event) =>
                  update(line.position, { unit: event.target.value as DisplayUnit })
                }
                className="rounded border border-gray-300 px-2 py-1 text-sm disabled:bg-gray-100"
              >
                {DISPLAY_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1 text-sm text-gray-600">
                <input
                  type="checkbox"
                  name={`remove_${line.position}`}
                  checked={ls.removed}
                  onChange={(event) => update(line.position, { removed: event.target.checked })}
                />
                Fjern
              </label>
              {line.usedInStep && ls.removed ? (
                <span className="text-xs text-amber-700">brukes i et steg → krever agent</span>
              ) : null}
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
        <span className="text-sm text-gray-700">
          {hasChanges ? feedback.feedback : "Gjør en endring for å fortsette."}
        </span>
        <button
          type="submit"
          disabled={!hasChanges}
          className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300"
        >
          {feedback.buttonLabel}
        </button>
      </div>
    </form>
  );
}
