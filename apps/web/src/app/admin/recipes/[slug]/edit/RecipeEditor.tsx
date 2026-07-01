"use client";

import { useMemo, useRef, useState } from "react";
import {
  classifyRecipeEdit,
  foldDiacritics,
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
  /** Telt delenhet («fedd»/«skive»/«båt»); låser enheten til delenheten. */
  countedUnit?: string;
  unspecifiedQuantity: boolean;
  /** Brukes linja i et tilberedningssteg? (Fjerning ⇒ krever agentgjennomgang.) */
  usedInStep: boolean;
  /** Enhetene admin kan velge for linja (kun masse-oppløsbare). Tom ⇒ kan ikke redigere mengde her. */
  resolvableUnits: DisplayUnit[];
}

/** En søkbar korpus-ingrediens for «legg til» (vanlig navn + oppløselige enheter for en ny linje). */
export interface AddCorpusItem {
  id: string;
  name: string;
  resolvableUnits: DisplayUnit[];
}

interface LineState {
  quantity: string;
  unit: DisplayUnit;
  removed: boolean;
}

/** En ny ingredienslinje admin har lagt til (før lagring). */
interface AddedLine {
  key: number;
  ingredientId: string;
  name: string;
  displayQuantity: number;
  displayUnit: DisplayUnit;
  note?: string;
}

/** Deler en tekstblokk i ett steg per (ikke-tom) linje. */
function parseSteps(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/**
 * Interaktiv redigering av en publisert oppskrift (ADR 0132, slice 4a + 4b): mengde/enhet + fjerning av
 * ingredienslinjer (umiddelbart), pluss å legge til en kjent ingrediens (umiddelbart), endre utstyr eller
 * skrive om fremgangsmåten (agent-sporet). Live-klassifiseringen (samme kjerne som server-siden) forteller
 * om settet kan lagres nå eller må overlates til agentene.
 */
export function RecipeEditor({
  recipeId,
  slug,
  lines,
  addCorpus,
  equipment,
  steps,
}: {
  recipeId: string;
  slug: string;
  lines: EditorLine[];
  addCorpus: AddCorpusItem[];
  equipment: string[];
  steps: string[];
}) {
  const [state, setState] = useState<Record<number, LineState>>(() =>
    Object.fromEntries(
      lines.map((line) => [
        line.position,
        {
          quantity: line.displayQuantity !== undefined ? String(line.displayQuantity) : "",
          unit: line.displayUnit ?? line.resolvableUnits[0] ?? "g",
          removed: false,
        },
      ]),
    ),
  );
  const [added, setAdded] = useState<AddedLine[]>([]);
  const [removedEquipment, setRemovedEquipment] = useState<Set<string>>(new Set());
  const [newEquipment, setNewEquipment] = useState<string[]>([]);
  const [editingSteps, setEditingSteps] = useState(false);
  const [stepsText, setStepsText] = useState(() => steps.join("\n"));
  const addedKey = useRef(0);

  const update = (position: number, patch: Partial<LineState>) =>
    setState((prev) => {
      const current = prev[position] ?? { quantity: "", unit: "g" as DisplayUnit, removed: false };
      return { ...prev, [position]: { ...current, ...patch } };
    });

  const editedSteps = useMemo(() => parseSteps(stepsText), [stepsText]);
  const stepsChanged = editingSteps && !arraysEqual(editedSteps, steps);

  // Live-klassifisering: bygg endringene fra tilstanden og avgjør spor (samme kjerne som server-siden).
  // UI-et tilbyr KUN oppløsbare enheter, så «umiddelbar» her speiler server-gaten; «agent» trigges av
  // fjerning av en steg-brukt ingrediens, endret utstyr eller endret stegtekst.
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
      if (line.displayQuantity === qty && line.displayUnit === ls.unit) continue;
      changes.push({
        type: "set_quantity",
        linePosition: line.position,
        displayQuantity: qty,
        displayUnit: ls.unit,
      });
    }
    for (const line of added) {
      changes.push({
        type: "add_ingredient",
        ingredientId: line.ingredientId,
        displayQuantity: line.displayQuantity,
        displayUnit: line.displayUnit,
        ...(line.note ? { note: line.note } : {}),
      });
    }
    for (const name of removedEquipment) changes.push({ type: "remove_equipment", name });
    for (const name of newEquipment) changes.push({ type: "add_equipment", name });
    if (stepsChanged && editedSteps.length > 0) changes.push({ type: "edit_steps", steps: editedSteps });

    const lineById = new Map(lines.map((line) => [line.position, line]));
    const ctx: RecipeEditContext = {
      isKnownIngredient: () => true, // tillegg velges fra korpuset (alltid kjent)
      isUnitUsable: () => true, // UI begrenser valgene til oppløsbare enheter
      lineIngredientId: (pos) => lineById.get(pos)?.ingredientId,
      isLineUsedInStep: (pos) => lineById.get(pos)?.usedInStep ?? false,
    };
    return {
      feedback: recipeEditFeedback(classifyRecipeEdit(changes, ctx)),
      hasChanges: changes.length > 0,
    };
  }, [state, lines, added, removedEquipment, newEquipment, stepsChanged, editedSteps]);

  return (
    <form action={applyRecipeEdits} className="mt-6 space-y-6">
      <input type="hidden" name="recipeId" value={recipeId} />
      <input type="hidden" name="slug" value={slug} />
      {/* Serialiserte tillegg (slice 4b): server-siden re-validerer alt. */}
      <input
        type="hidden"
        name="additions"
        value={JSON.stringify(
          added.map((line) => ({
            ingredientId: line.ingredientId,
            displayQuantity: line.displayQuantity,
            displayUnit: line.displayUnit,
            ...(line.note ? { note: line.note } : {}),
          })),
        )}
      />
      <input type="hidden" name="equipmentAdds" value={JSON.stringify(newEquipment)} />
      <input type="hidden" name="equipmentRemoves" value={JSON.stringify([...removedEquipment])} />
      <input type="hidden" name="steps" value={JSON.stringify(stepsChanged ? editedSteps : [])} />

      <section>
        <h2 className="text-lg font-semibold text-gray-900">Ingredienser</h2>
        <ul className="mt-2 space-y-2">
          {lines.map((line) => {
            const ls = state[line.position];
            if (!ls) return null;
            const locked = line.resolvableUnits.length === 0;
            const isCounted = line.countedUnit !== undefined;
            return (
              <li
                key={line.position}
                className={`flex flex-wrap items-center gap-3 rounded-lg border p-3 ${
                  ls.removed ? "border-red-200 bg-red-50 opacity-70" : "border-gray-200"
                }`}
              >
                <span className="min-w-[10rem] flex-1 font-medium text-gray-900">{line.name}</span>

                {locked ? (
                  <span className="text-sm text-gray-500">
                    {line.displayQuantity ?? "?"} {line.countedUnit ?? line.displayUnit ?? ""} (kan
                    ikke redigeres her ennå)
                  </span>
                ) : (
                  <>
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
                    {isCounted ? (
                      <>
                        {/* Delenhet (f.eks. «fedd») er låst – hel-vare-vekt brukes aldri (ADR 0099). */}
                        <span className="text-sm text-gray-700">{line.countedUnit}</span>
                        <input type="hidden" name={`unit_${line.position}`} value="stk" />
                      </>
                    ) : (
                      <select
                        name={`unit_${line.position}`}
                        value={ls.unit}
                        disabled={ls.removed}
                        onChange={(event) =>
                          update(line.position, { unit: event.target.value as DisplayUnit })
                        }
                        className="rounded border border-gray-300 px-2 py-1 text-sm disabled:bg-gray-100"
                      >
                        {line.resolvableUnits.map((unit) => (
                          <option key={unit} value={unit}>
                            {unit}
                          </option>
                        ))}
                      </select>
                    )}
                  </>
                )}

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

        {/* Legg til en kjent ingrediens (slice 4b). Ukjente ingredienser finnes ikke i korpus-søket. */}
        <AddIngredient
          corpus={addCorpus}
          onAdd={(item, quantity, unit, note) =>
            setAdded((current) => [
              ...current,
              {
                key: (addedKey.current += 1),
                ingredientId: item.id,
                name: item.name,
                displayQuantity: quantity,
                displayUnit: unit,
                ...(note ? { note } : {}),
              },
            ])
          }
        />
        {added.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {added.map((line) => (
              <li
                key={line.key}
                className="flex flex-wrap items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3"
              >
                <span className="min-w-[10rem] flex-1 font-medium text-gray-900">
                  {line.name}{" "}
                  <span className="font-normal text-gray-600">
                    {line.displayQuantity} {line.displayUnit}
                    {line.note ? `, ${line.note}` : ""}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setAdded((current) => current.filter((l) => l.key !== line.key))}
                  className="text-xs text-red-600 hover:underline"
                  aria-label={`Fjern ${line.name}`}
                >
                  Fjern
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <EquipmentEditor
        equipment={equipment}
        removed={removedEquipment}
        added={newEquipment}
        onToggleRemove={(name) =>
          setRemovedEquipment((current) => {
            const next = new Set(current);
            if (next.has(name)) next.delete(name);
            else next.add(name);
            return next;
          })
        }
        onAdd={(name) => setNewEquipment((current) => [...current, name])}
        onRemoveAdded={(name) =>
          setNewEquipment((current) => current.filter((value) => value !== name))
        }
      />

      <StepsEditor
        editing={editingSteps}
        text={stepsText}
        changed={stepsChanged}
        onToggle={(next) => {
          setEditingSteps(next);
          if (!next) setStepsText(steps.join("\n"));
        }}
        onChange={setStepsText}
      />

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

/** «Legg til ingrediens»: korpus-søk på vanlig navn + mengde + oppløselig enhet + valgfritt notat. */
function AddIngredient({
  corpus,
  onAdd,
}: {
  corpus: AddCorpusItem[];
  onAdd: (item: AddCorpusItem, quantity: number, unit: DisplayUnit, note: string) => void;
}) {
  const [item, setItem] = useState<AddCorpusItem | null>(null);
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState<DisplayUnit>("g");
  const [note, setNote] = useState("");

  function choose(next: AddCorpusItem | null) {
    setItem(next);
    setUnit(next?.resolvableUnits[0] ?? "g");
  }

  function commit() {
    if (!item) return;
    const qty = Number(quantity.replace(",", "."));
    if (!Number.isFinite(qty) || qty <= 0) return;
    onAdd(item, qty, unit, note.trim());
    choose(null);
    setQuantity("");
    setNote("");
  }

  return (
    <div className="mt-4 rounded-lg border border-dashed border-gray-300 p-3">
      <p className="text-sm font-medium text-gray-800">Legg til ingrediens</p>
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <div className="min-w-[12rem] flex-1">
          <CorpusPicker corpus={corpus} selected={item} onSelect={choose} />
        </div>
        {item ? (
          <>
            <input
              type="number"
              step="any"
              min="0"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              placeholder="Mengde"
              className="w-24 rounded border border-gray-300 px-2 py-1 text-sm"
            />
            <select
              value={unit}
              onChange={(event) => setUnit(event.target.value as DisplayUnit)}
              className="rounded border border-gray-300 px-2 py-1 text-sm"
            >
              {item.resolvableUnits.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Notat (valgfritt)"
              className="w-40 rounded border border-gray-300 px-2 py-1 text-sm"
            />
            <button
              type="button"
              onClick={commit}
              className="rounded bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700"
            >
              Legg til
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

/** Utstyr: kryss av for å fjerne eksisterende, eller legg til nytt. Alt utstyr er agent-sporet. */
function EquipmentEditor({
  equipment,
  removed,
  added,
  onToggleRemove,
  onAdd,
  onRemoveAdded,
}: {
  equipment: string[];
  removed: Set<string>;
  added: string[];
  onToggleRemove: (name: string) => void;
  onAdd: (name: string) => void;
  onRemoveAdded: (name: string) => void;
}) {
  const [draft, setDraft] = useState("");

  function commit() {
    const name = draft.trim();
    if (name.length === 0) return;
    if (equipment.includes(name) || added.includes(name)) return;
    onAdd(name);
    setDraft("");
  }

  return (
    <section>
      <h2 className="text-lg font-semibold text-gray-900">Utstyr</h2>
      <p className="mt-1 text-sm text-gray-600">Utstyrsendringer gjennomgås av agentene.</p>
      {equipment.length === 0 && added.length === 0 ? (
        <p className="mt-2 text-sm text-gray-500">Ingen utstyr er oppgitt.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {equipment.map((name) => (
            <li
              key={name}
              className={`flex items-center justify-between gap-3 rounded-lg border p-3 ${
                removed.has(name) ? "border-red-200 bg-red-50 opacity-70" : "border-gray-200"
              }`}
            >
              <span className={removed.has(name) ? "text-gray-500 line-through" : "text-gray-900"}>
                {name}
              </span>
              <label className="flex items-center gap-1 text-sm text-gray-600">
                <input
                  type="checkbox"
                  checked={removed.has(name)}
                  onChange={() => onToggleRemove(name)}
                />
                Fjern
              </label>
            </li>
          ))}
          {added.map((name) => (
            <li
              key={`ny-${name}`}
              className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3"
            >
              <span className="text-gray-900">{name} (nytt)</span>
              <button
                type="button"
                onClick={() => onRemoveAdded(name)}
                className="text-xs text-red-600 hover:underline"
                aria-label={`Fjern ${name}`}
              >
                Fjern
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
            }
          }}
          placeholder="Nytt utstyr, f.eks. «stavmikser»"
          className="w-64 rounded border border-gray-300 px-2 py-1 text-sm"
        />
        <button
          type="button"
          onClick={commit}
          className="rounded border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-50"
        >
          Legg til utstyr
        </button>
      </div>
    </section>
  );
}

/** Fremgangsmåte: skriv om hele stegteksten (ett steg per linje). Alltid agent-sporet. */
function StepsEditor({
  editing,
  text,
  changed,
  onToggle,
  onChange,
}: {
  editing: boolean;
  text: string;
  changed: boolean;
  onToggle: (next: boolean) => void;
  onChange: (text: string) => void;
}) {
  return (
    <section>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-gray-900">Fremgangsmåte</h2>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={editing} onChange={(event) => onToggle(event.target.checked)} />
          Skriv om stegene
        </label>
      </div>
      <p className="mt-1 text-sm text-gray-600">
        Endret stegtekst gjennomgås av agentene (språkvask + nye strukturerte steg). Ett steg per linje.
      </p>
      {editing ? (
        <>
          <textarea
            value={text}
            onChange={(event) => onChange(event.target.value)}
            rows={Math.max(4, text.split("\n").length + 1)}
            className="mt-2 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-gray-500 focus:outline-none"
          />
          {!changed ? (
            <p className="mt-1 text-xs text-gray-500">
              Endre teksten for å sende stegene til agentene.
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

/** Søk-og-velg på vanlig ingrediensnavn. Viser valgt ingrediens som en chip med «bytt»-mulighet. */
function CorpusPicker({
  corpus,
  selected,
  onSelect,
}: {
  corpus: AddCorpusItem[];
  selected: AddCorpusItem | null;
  onSelect: (item: AddCorpusItem | null) => void;
}) {
  const [query, setQuery] = useState("");

  const matches = useMemo(() => {
    const folded = foldDiacritics(query.trim().toLowerCase());
    if (folded.length === 0) return [];
    return corpus
      .filter((item) => foldDiacritics(item.name.toLowerCase()).includes(folded))
      .slice(0, 8);
  }, [corpus, query]);

  if (selected) {
    return (
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-sm text-gray-800 ring-1 ring-gray-300">
          {selected.name}
        </span>
        <button
          type="button"
          onClick={() => {
            onSelect(null);
            setQuery("");
          }}
          className="text-xs text-gray-500 hover:text-gray-800 hover:underline"
        >
          Bytt
        </button>
      </div>
    );
  }

  return (
    <div>
      <input
        type="text"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Søk, f.eks. «hvitløk» …"
        className="block w-full rounded border border-gray-300 px-2 py-1 text-sm"
      />
      {matches.length > 0 ? (
        <ul className="mt-1 max-h-56 overflow-auto rounded-md border border-gray-200 bg-white">
          {matches.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  onSelect(item);
                  setQuery("");
                }}
                className="block w-full px-3 py-2 text-left text-sm text-gray-800 hover:bg-gray-100"
              >
                {item.name}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
