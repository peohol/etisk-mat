"use client";

import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { Score } from "@etisk-mat/domain";
import { EmptyState, Icon } from "@etisk-mat/ui";
import { RecipeCard } from "@/components/RecipeCard";
import type { RecipeCardChip } from "@/components/RecipeCard";
import { usePreferences } from "@/lib/preferences/usePreferences";
import type { PersistedPreferences } from "@/lib/preferences/types";
import { priceEstimateLabel } from "@/lib/format-price";

export interface RecipeListItem {
  slug: string;
  title: string;
  description?: string;
  servings: number;
  totalTimeMinutes?: number;
  pricePerServingNok?: number;
  /** Typisk kr/porsjon-spenn (lav/høy) – vises som spenn på kortene når båndet finnes. */
  priceRangeLowNok?: number;
  priceRangeHighNok?: number;
  /** Naturlig energi (kcal) per porsjon når fullt kildebelagt – for kcal-mål-skalering i søket. */
  energyPerServingKcal: number | null;
  tags: string[];
  scores: Score[];
  dietChips: RecipeCardChip[];
  rating?: { average: number; count: number };
  healthValue: number | null;
  healthKind: "scored" | "preliminary" | "unscored";
  hasNutrition: boolean;
  searchText: string;
}

function metaFor(item: RecipeListItem): { icon: "clock" | "price"; label: string }[] {
  const meta: { icon: "clock" | "price"; label: string }[] = [];
  if (item.totalTimeMinutes != null) meta.push({ icon: "clock", label: `${item.totalTimeMinutes} min` });
  const price = priceEstimateLabel(item);
  if (price != null) meta.push({ icon: "price", label: `${price} per porsjon` });
  return meta;
}

type SortKey = "relevance" | "rating" | "health";

export interface Filters {
  sort: SortKey;
  meals: string[];
  minHealth: number;
  onlySourced: boolean;
  hidePreliminary: boolean;
}

const DEFAULT_FILTERS: Filters = {
  sort: "relevance",
  meals: [],
  minHealth: 0,
  onlySourced: false,
  hidePreliminary: false,
};

const MEALS: [string, string][] = [
  ["frokost", "Frokost"],
  ["middag", "Middag"],
  ["suppe", "Suppe"],
  ["gryterett", "Gryterett"],
];

const SORTS: [SortKey, string][] = [
  ["relevance", "Relevans"],
  ["rating", "Mest likt"],
  ["health", "Helse"],
];

function applyFilters(items: RecipeListItem[], query: string, filters: Filters): RecipeListItem[] {
  const q = query.trim().toLowerCase();
  let list = items.filter((item) => {
    if (q && !item.searchText.includes(q)) return false;
    if (filters.meals.length && !filters.meals.some((meal) => item.tags.includes(meal))) return false;
    if (filters.minHealth > 0 && (item.healthValue == null || item.healthValue < filters.minHealth))
      return false;
    if (filters.onlySourced && !item.hasNutrition) return false;
    if (filters.hidePreliminary && item.healthKind !== "scored") return false;
    return true;
  });
  if (filters.sort === "health") {
    list = [...list].sort((a, b) => (b.healthValue ?? -1) - (a.healthValue ?? -1));
  } else if (filters.sort === "rating") {
    list = [...list].sort((a, b) => (b.rating?.average ?? -1) - (a.rating?.average ?? -1));
  }
  return list;
}

function Toggle({
  active,
  icon,
  onClick,
  children,
}: {
  active: boolean;
  icon?: "leaf" | "sourced" | "info";
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className="em-filterchip" aria-pressed={active} onClick={onClick} style={{ height: 34 }}>
      {icon ? <Icon name={icon} size={13} /> : null}
      {children}
      {active ? <Icon name="check" size={13} /> : null}
    </button>
  );
}

function FilterRail({
  filters,
  setFilters,
  remember,
  setRemember,
}: {
  filters: Filters;
  setFilters: (f: Filters) => void;
  remember: boolean;
  setRemember: (value: boolean) => void;
}) {
  const update = (patch: Partial<Filters>) => setFilters({ ...filters, ...patch });
  const toggleMeal = (meal: string) =>
    update({
      meals: filters.meals.includes(meal)
        ? filters.meals.filter((m) => m !== meal)
        : [...filters.meals, meal],
    });
  return (
    <aside className="emd-rail">
      <div className="em-card em-card--pad" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <strong style={{ fontSize: 14 }}>Filtre</strong>
          <button type="button" className="em-linkbtn" onClick={() => setFilters(DEFAULT_FILTERS)}>
            Nullstill
          </button>
        </div>

        <label className="em-checkrow" style={{ fontSize: 13 }}>
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Husk mine preferanser
        </label>

        <div className="emd-rail__group">
          <div className="em-eyebrow">Måltid</div>
          <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
            {MEALS.map(([meal, label]) => (
              <Toggle key={meal} active={filters.meals.includes(meal)} onClick={() => toggleMeal(meal)}>
                {label}
              </Toggle>
            ))}
          </div>
        </div>

        <div className="emd-rail__group">
          <div className="em-eyebrow">Minste helsenivå</div>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={filters.minHealth}
            onChange={(event) => update({ minHealth: Number(event.target.value) })}
            style={{ width: "100%", accentColor: "var(--em-accent)" }}
          />
          <div className="em-faint" style={{ fontSize: 11, textAlign: "right" }}>
            {filters.minHealth === 0 ? "Ingen grense" : `Minst ~${filters.minHealth}`}
          </div>
        </div>

        <div className="emd-rail__group">
          <div className="em-eyebrow">Datakvalitet</div>
          <Toggle active={filters.onlySourced} icon="sourced" onClick={() => update({ onlySourced: !filters.onlySourced })}>
            Kun kildebelagt næring
          </Toggle>
          <Toggle
            active={filters.hidePreliminary}
            icon="info"
            onClick={() => update({ hidePreliminary: !filters.hidePreliminary })}
          >
            Skjul foreløpige skårer
          </Toggle>
        </div>

        <div className="emd-rail__group" style={{ opacity: 0.55 }}>
          <div className="em-eyebrow">Kosthold og allergener</div>
          <div className="em-search" style={{ pointerEvents: "none", height: 38 }}>
            <Icon name="leaf" size={15} />
            <span style={{ flex: 1, fontSize: 13 }}>Krever ingrediensdata · kommer</span>
          </div>
        </div>
      </div>
    </aside>
  );
}

export function RecipesList({
  items,
  initialQuery,
  isLoggedIn,
  serverInitial,
}: {
  items: RecipeListItem[];
  initialQuery: string;
  isLoggedIn: boolean;
  serverInitial: PersistedPreferences | null;
}) {
  const [q, setQ] = useState(initialQuery);
  const { prefs, update: updatePrefs, remember, setRemember } = usePreferences({ isLoggedIn, serverInitial });
  const filters: Filters = {
    sort: prefs.recipeFilters.sort,
    meals: prefs.recipeFilters.meals,
    minHealth: prefs.recipeFilters.minHealth,
    onlySourced: prefs.recipeFilters.onlySourced,
    hidePreliminary: prefs.recipeFilters.hidePreliminary,
  };
  const setFilters = (f: Filters) =>
    updatePrefs({ recipeFilters: { ...prefs.recipeFilters, ...f } });
  const results = useMemo(() => applyFilters(items, q, filters), [items, q, filters]);

  return (
    <div className="emd-page">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">Oppskrifter</h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6 }}>
            {results.length} {results.length === 1 ? "oppskrift" : "oppskrifter"} · alt er eksempeldata
          </p>
        </div>
        <div style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
          <span className="em-faint" style={{ fontSize: 12 }}>
            Sortér
          </span>
          {SORTS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="em-filterchip"
              style={{ height: 34 }}
              aria-pressed={filters.sort === value}
              onClick={() => setFilters({ ...filters, sort: value })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: 18 }}>
        <div className="em-search">
          <Icon name="search" size={18} />
          <input
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Søk i oppskrifter …"
            aria-label="Søk i oppskrifter"
          />
          {q ? (
            <button
              type="button"
              className="em-sheet__close"
              style={{ width: 24, height: 24 }}
              onClick={() => setQ("")}
              aria-label="Tøm søk"
            >
              <Icon name="close" size={13} />
            </button>
          ) : null}
        </div>
      </div>

      <div className="emd-list">
        <FilterRail filters={filters} setFilters={setFilters} remember={remember} setRemember={setRemember} />
        <div className="emd-listmain">
          {results.length === 0 ? (
            <EmptyState
              icon="search"
              title="Ingen treff"
              text="Ingen oppskrifter passer søket og filtrene. Prøv å fjerne et filter eller søk bredere."
              action={
                <button
                  type="button"
                  className="em-btn em-btn--ghost em-btn--sm"
                  onClick={() => {
                    setQ("");
                    setFilters(DEFAULT_FILTERS);
                  }}
                >
                  Nullstill alt
                </button>
              }
            />
          ) : (
            <div className="emd-cards">
              {results.map((recipe) => (
                <RecipeCard
                  key={recipe.slug}
                  href={`/recipes/${recipe.slug}`}
                  title={recipe.title}
                  description={recipe.description}
                  meta={metaFor(recipe)}
                  chips={recipe.dietChips}
                  rating={recipe.rating}
                  scores={recipe.scores}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
