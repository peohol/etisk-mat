"use client";

import { useMemo, useState, useTransition } from "react";
import type { IngredientCategory, RecipeSortKey, UserPreferences } from "@etisk-mat/domain";
import { savePreferences } from "./preferences-actions";

export interface PrefIngredient {
  id: string;
  name: string;
  category: IngredientCategory;
}

export interface PreferenceFormProps {
  ingredients: PrefIngredient[];
  initial: UserPreferences;
}

const EXCLUDABLE: [IngredientCategory, string][] = [
  ["kjøtt", "Kjøtt"],
  ["fisk_skalldyr", "Fisk og skalldyr"],
  ["meieri", "Meieri"],
  ["egg", "Egg"],
];

const SUBSTITUTE_FROM: IngredientCategory[] = ["kjøtt", "fisk_skalldyr"];

export function PreferenceForm({ ingredients, initial }: PreferenceFormProps) {
  const altCandidates = useMemo(
    () => ingredients.filter((i) => i.category === "belgfrukt" || i.category === "nøtter_frø"),
    [ingredients],
  );

  const [pantry, setPantry] = useState<Set<string>>(new Set(initial.pantryIngredientIds));
  const [query, setQuery] = useState("");
  const [excluded, setExcluded] = useState<Set<IngredientCategory>>(
    new Set(initial.ingredients.excludedCategories),
  );
  const initialAlts = initial.ingredients.substitutions.flatMap((s) => s.toIngredientIds);
  const [substitute, setSubstitute] = useState(initial.ingredients.substitutions.length > 0);
  const [alternatives, setAlternatives] = useState<Set<string>>(
    new Set(initialAlts.length > 0 ? initialAlts : altCandidates.map((i) => i.id)),
  );
  const [diets, setDiets] = useState(initial.recipeFilters.diets);
  const [minHealth, setMinHealth] = useState(initial.recipeFilters.minHealth);
  const [onlySourced, setOnlySourced] = useState(initial.recipeFilters.onlySourced);
  const [hidePreliminary, setHidePreliminary] = useState(initial.recipeFilters.hidePreliminary);
  const [sort, setSort] = useState<RecipeSortKey>(initial.recipeFilters.sort);

  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<"idle" | "saved" | "error">("idle");

  const filteredIngredients = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? ingredients.filter((i) => i.name.toLowerCase().includes(q)) : ingredients;
    return [...list].sort((a, b) => a.name.localeCompare(b.name, "nb-NO"));
  }, [ingredients, query]);

  function toggleSet<T>(setter: (fn: (prev: Set<T>) => Set<T>) => void, value: T) {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  }

  function onSave() {
    setStatus("idle");
    const substitutions =
      substitute && alternatives.size > 0
        ? SUBSTITUTE_FROM.map((fromCategory) => ({
            fromCategory,
            toIngredientIds: [...alternatives],
          }))
        : [];
    startTransition(async () => {
      const result = await savePreferences({
        recipeFilters: { sort, meals: initial.recipeFilters.meals, minHealth, onlySourced, hidePreliminary, diets },
        ingredients: {
          excludedIngredientIds: initial.ingredients.excludedIngredientIds,
          excludedCategories: [...excluded],
          substitutions,
        },
        pantryIngredientIds: [...pantry],
      });
      setStatus(result.ok ? "saved" : "error");
    });
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Mine ingredienser («hva har jeg»)</h2>
        <p className="text-sm text-gray-600">
          Krysser du av her, huskes utvalget – og «hva kan jeg lage» fylles ut automatisk.
        </p>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Søk etter ingrediens…"
          className="w-full max-w-sm rounded border border-gray-300 px-3 py-2 text-sm"
        />
        <ul className="grid max-h-72 grid-cols-2 gap-1 overflow-y-auto pr-2 sm:grid-cols-3">
          {filteredIngredients.map((i) => (
            <li key={i.id}>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={pantry.has(i.id)} onChange={() => toggleSet(setPantry, i.id)} />
                {i.name}
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Utelat ingredienskategorier</h2>
        <p className="text-sm text-gray-600">Disse regnes aldri som tilgjengelige i forslagene.</p>
        <div className="flex flex-wrap gap-3">
          {EXCLUDABLE.map(([cat, label]) => (
            <label key={cat} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={excluded.has(cat)} onChange={() => toggleSet(setExcluded, cat)} />
              {label}
            </label>
          ))}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Erstatt kjøtt og fisk når mulig</h2>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={substitute} onChange={(e) => setSubstitute(e.target.checked)} />
          Foreslå retter der kjøtt/fisk byttes med alternativene under
        </label>
        {substitute ? (
          <div className="flex flex-wrap gap-3 pl-6">
            {altCandidates.map((i) => (
              <label key={i.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={alternatives.has(i.id)}
                  onChange={() => toggleSet(setAlternatives, i.id)}
                />
                {i.name}
              </label>
            ))}
          </div>
        ) : null}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Standard oppskriftsfiltre</h2>
        <div className="flex flex-wrap gap-4">
          {(["vegansk", "vegetarisk", "glutenfri"] as const).map((diet) => (
            <label key={diet} className="flex items-center gap-2 text-sm capitalize">
              <input
                type="checkbox"
                checked={diets[diet]}
                onChange={(e) => setDiets({ ...diets, [diet]: e.target.checked })}
              />
              {diet}
            </label>
          ))}
        </div>
        <label className="block text-sm">
          Minste helseskår: {minHealth === 0 ? "ingen grense" : `~${minHealth}`}
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={minHealth}
            onChange={(e) => setMinHealth(Number(e.target.value))}
            className="mt-1 block w-full max-w-sm"
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={onlySourced} onChange={(e) => setOnlySourced(e.target.checked)} />
          Bare oppskrifter med kildebelagt næring
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={hidePreliminary}
            onChange={(e) => setHidePreliminary(e.target.checked)}
          />
          Skjul oppskrifter med foreløpige/uskårede verdier
        </label>
        <label className="block text-sm">
          Sortering
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as RecipeSortKey)}
            className="mt-1 block rounded border border-gray-300 px-2 py-1"
          >
            <option value="relevance">Relevans</option>
            <option value="rating">Mest likt</option>
            <option value="health">Helse</option>
          </select>
        </label>
      </section>

      <div className="flex items-center gap-3">
        <button type="button" onClick={onSave} disabled={pending} className="em-btn em-btn--primary">
          {pending ? "Lagrer…" : "Lagre preferanser"}
        </button>
        {status === "saved" ? <span className="text-sm text-green-800">Lagret.</span> : null}
        {status === "error" ? (
          <span className="text-sm text-red-700">Klarte ikke å lagre. Prøv igjen.</span>
        ) : null}
      </div>
    </div>
  );
}
