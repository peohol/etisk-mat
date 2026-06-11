"use client";

import { useMemo, useState, useTransition } from "react";
import type { IngredientCategory, RecipeSortKey, UserPreferences } from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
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

function GroupHeading({ title, text }: { title: string; text?: string }) {
  return (
    <div>
      <h3 className="em-display" style={{ fontSize: 16.5 }}>
        {title}
      </h3>
      {text ? (
        <p className="em-muted" style={{ fontSize: 13, marginTop: 3 }}>
          {text}
        </p>
      ) : null}
    </div>
  );
}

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
    <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <GroupHeading
          title="Mine ingredienser («hva har jeg»)"
          text="Krysser du av her, huskes utvalget – og «Hva kan jeg lage?» fylles ut automatisk."
        />
        <div className="em-search" style={{ height: 40, maxWidth: 360 }}>
          <Icon name="search" size={16} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Søk etter ingrediens …"
            aria-label="Søk etter ingrediens"
          />
        </div>
        <ul
          style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
            gap: 2,
            maxHeight: 290,
            overflowY: "auto",
          }}
        >
          {filteredIngredients.map((i) => (
            <li key={i.id}>
              <label className="em-checkrow">
                <input type="checkbox" checked={pantry.has(i.id)} onChange={() => toggleSet(setPantry, i.id)} />
                {i.name}
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <GroupHeading
          title="Utelat ingredienskategorier"
          text="Disse regnes aldri som tilgjengelige i forslagene."
        />
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          {EXCLUDABLE.map(([cat, label]) => (
            <label key={cat} className="em-checkrow">
              <input type="checkbox" checked={excluded.has(cat)} onChange={() => toggleSet(setExcluded, cat)} />
              {label}
            </label>
          ))}
        </div>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <GroupHeading title="Erstatt kjøtt og fisk når mulig" />
        <label className="em-checkrow">
          <input type="checkbox" checked={substitute} onChange={(e) => setSubstitute(e.target.checked)} />
          Foreslå retter der kjøtt/fisk byttes med alternativene under
        </label>
        {substitute ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, paddingLeft: 22 }}>
            {altCandidates.map((i) => (
              <label key={i.id} className="em-checkrow">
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

      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <GroupHeading title="Standard oppskriftsfiltre" />
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          {(["vegansk", "vegetarisk", "glutenfri"] as const).map((diet) => (
            <label key={diet} className="em-checkrow" style={{ textTransform: "capitalize" }}>
              <input
                type="checkbox"
                checked={diets[diet]}
                onChange={(e) => setDiets({ ...diets, [diet]: e.target.checked })}
              />
              {diet}
            </label>
          ))}
        </div>
        <label className="em-field" style={{ maxWidth: 360 }}>
          Minste helsenivå: {minHealth === 0 ? "ingen grense" : `~${minHealth}`}
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={minHealth}
            onChange={(e) => setMinHealth(Number(e.target.value))}
            style={{ width: "100%", accentColor: "var(--em-accent)" }}
          />
        </label>
        <label className="em-checkrow">
          <input type="checkbox" checked={onlySourced} onChange={(e) => setOnlySourced(e.target.checked)} />
          Bare oppskrifter med kildebelagt næring
        </label>
        <label className="em-checkrow">
          <input
            type="checkbox"
            checked={hidePreliminary}
            onChange={(e) => setHidePreliminary(e.target.checked)}
          />
          Skjul oppskrifter med foreløpige/manglende vurderinger
        </label>
        <label className="em-field" style={{ maxWidth: 220 }}>
          Sortering
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as RecipeSortKey)}
            className="em-input"
          >
            <option value="relevance">Relevans</option>
            <option value="rating">Mest likt</option>
            <option value="health">Helse</option>
          </select>
        </label>
      </section>

      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <button type="button" onClick={onSave} disabled={pending} className="em-btn em-btn--primary">
          {pending ? "Lagrer …" : "Lagre preferanser"}
        </button>
        {status === "saved" ? (
          <span style={{ fontSize: 13, color: "var(--em-good)", fontWeight: 600 }}>Lagret.</span>
        ) : null}
        {status === "error" ? (
          <span style={{ fontSize: 13, color: "#9a3b2e", fontWeight: 600 }}>
            Klarte ikke å lagre. Prøv igjen.
          </span>
        ) : null}
      </div>
    </div>
  );
}
