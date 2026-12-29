"use client";

import { ChoiceFields } from "@/components/ChoiceFields";
import { useId, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  NO_RECIPE_CATEGORIES,
  countRecipeCategories,
  savedCategoryChoices,
} from "@etisk-mat/domain";
import {
  ALLERGEN_LABELS_NB,
  RECIPE_CATEGORY_DIMENSIONS,
  type Allergen,
  type RecipeCategories,
  type RecipeCategoryCounts,
  type RecipeSortDirection,
} from "@etisk-mat/domain";
import { EmptyState, Icon, Sheet, Tooltip, scaleColor } from "@etisk-mat/ui";
import { RecipeCard } from "@/components/RecipeCard";
import { CategoryFilterGroups } from "@/components/CategoryFilterGroups";
import { AllergenFilterControl } from "@/components/AllergenFilterControl";
import { useRoomBelow, useScrollHints } from "@/components/scroll-panel";
import { useLayoutVariant } from "@/lib/layout-variant";
import { usePreferences } from "@/lib/preferences/usePreferences";
import type { PersistedPreferences, ServerPreferences } from "@/lib/preferences/types";
import type { IngredientSearchItem } from "@/lib/search-data";
import { partitionByExclusions } from "@/lib/exclusions";
import { priceEstimateLabel } from "@/lib/format-price";
import { energyScaleFactor } from "@/lib/energy-scaling";
import {
  DEFAULT_FILTERS,
  DIET_OPTIONS,
  MIN_SCORE_FILTERS,
  RATIO_CAVEAT,
  SORT_OPTIONS,
  filterRecipes,
  sortRecipes,
  type Filters,
  type RecipeListItem,
  type SortKey,
} from "@/lib/recipe-list";

function metaFor(item: RecipeListItem, scale = 1): { icon: "clock" | "price"; label: string }[] {
  const meta: { icon: "clock" | "price"; label: string }[] = [];
  if (item.totalTimeMinutes != null)
    meta.push({ icon: "clock", label: `${item.totalTimeMinutes} min` });
  const price = priceEstimateLabel(item, scale);
  if (price != null) meta.push({ icon: "price", label: `${price} per porsjon` });
  return meta;
}

/** Alle, vegetar (også vegansk) eller bare vegansk. */
function DietFilter({
  value,
  onChange,
}: {
  value: Filters["diet"];
  onChange: (value: Filters["diet"]) => void;
}) {
  const id = useId();
  return (
    <div className="emd-rail__group" role="group" aria-labelledby={id}>
      <div className="em-eyebrow" id={id}>
        Kosthold
      </div>
      <div className="em-seg em-seg--full">
        {DIET_OPTIONS.map(([option, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={value === option}
            onClick={() => onChange(option)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Glidebryter (visuell analog skala) for en minimums-skår. Bevisst uten tallvisning. */
function MinScoreSlider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="emd-rail__group">
      <div className="em-eyebrow">{label}</div>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label={label}
        className="em-slider"
        // Fylt del følger skår-gradienten (rød ved 0, gul ved 50, grønn ved 100); ufylt del er
        // en nøytral bane. Prosenten = value siden min=0/max=100.
        style={
          {
            "--em-slider-color": scaleColor(value).solid,
            "--em-slider-pct": `${value}%`,
          } as CSSProperties
        }
      />
    </div>
  );
}

/** Alle valgene i «Filtrer og sorter», likt i panelet og i vinduet på mobil. */
function FilterFields({
  ready,
  filters,
  setFilters,
  remember,
  setRemember,
  sortKey,
  setSortKey,
  sortDir,
  setSortDir,
  targetKcal,
  setTargetKcal,
  flushKcal,
  applyKcalAsDefault,
  setApplyKcalAsDefault,
  availableCategories,
  categoryCounts,
  allergenControl,
}: {
  /** Lagrede valg er lest inn, og feltene kan brukes. */
  ready: boolean;
  filters: Filters;
  setFilters: (f: Filters) => void;
  remember: boolean;
  setRemember: (value: boolean) => void;
  sortKey: SortKey;
  setSortKey: (key: SortKey) => void;
  sortDir: RecipeSortDirection;
  setSortDir: (dir: RecipeSortDirection) => void;
  targetKcal: number | null;
  setTargetKcal: (value: number | null) => void;
  /** Lagre kcal-målet umiddelbart (kalles på blur), så det er på plass før ev. navigering. */
  flushKcal: () => void;
  applyKcalAsDefault: boolean;
  setApplyKcalAsDefault: (value: boolean) => void;
  availableCategories: RecipeCategoryCounts;
  categoryCounts: RecipeCategoryCounts;
  /** Gjenbrukbar allergen-kontroll (delt med «Hva kan jeg lage?»). */
  allergenControl: ReactNode;
}) {
  const update = (patch: Partial<Filters>) => setFilters({ ...filters, ...patch });
  return (
    <ChoiceFields ready={ready}>
      <label className="em-checkrow" style={{ fontSize: 13 }}>
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        Husk mine preferanser
      </label>

      <hr className="em-divider" />

      <div className="emd-rail__group">
        <label className="em-eyebrow" htmlFor="filter-kcal">
          kcal per porsjon
        </label>
        <input
          id="filter-kcal"
          type="number"
          min={0}
          step={50}
          inputMode="numeric"
          value={targetKcal ?? ""}
          onChange={(event) => {
            const n = Number(event.target.value);
            setTargetKcal(event.target.value === "" || !Number.isFinite(n) || n <= 0 ? null : n);
          }}
          onBlur={flushKcal}
          placeholder="naturlig"
          aria-label="Mål-kalorier per porsjon (skalerer prisen)"
          style={{
            width: "100%",
            height: 34,
            borderRadius: 8,
            border: "1px solid var(--em-line)",
            padding: "0 8px",
            fontSize: 13,
          }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <label className="em-checkrow" style={{ fontSize: 13, flex: "0 1 auto" }}>
            <input
              type="checkbox"
              checked={applyKcalAsDefault}
              onChange={(event) => setApplyKcalAsDefault(event.target.checked)}
            />
            Bruk som standard
          </label>
          <Tooltip content="Når dette er huket av, lagres kcal-målet ditt og brukes automatisk når du åpner en oppskrift – oppskriftens egen kcal per porsjon overstyres da. Er du innlogget, huskes valget på kontoen din; ellers lagres det i nettleseren. La det stå av for at hver oppskrift skal beholde sin naturlige porsjonsstørrelse.">
            <Icon name="help" size={15} />
          </Tooltip>
        </div>
      </div>

      <hr className="em-divider" />

      <div className="emd-rail__group">
        <div className="em-eyebrow">Sorter</div>
        <div style={{ display: "flex", gap: 8 }}>
          <select
            value={sortKey}
            onChange={(event) => setSortKey(event.target.value as SortKey)}
            aria-label="Sorter oppskrifter etter"
            style={{
              flex: 1,
              minWidth: 0,
              height: 34,
              borderRadius: 8,
              border: "1px solid var(--em-line)",
              padding: "0 8px",
              fontSize: 13,
            }}
          >
            {SORT_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="em-filterchip"
            style={{ height: 34, opacity: sortKey === "relevance" ? 0.5 : 1 }}
            disabled={sortKey === "relevance"}
            aria-label={sortDir === "desc" ? "Høy til lav" : "Lav til høy"}
            onClick={() => setSortDir(sortDir === "desc" ? "asc" : "desc")}
          >
            {sortDir === "desc" ? "Høy–lav" : "Lav–høy"}
          </button>
        </div>
        {sortKey.startsWith("ratio-") ? (
          <p className="em-faint" style={{ fontSize: 12, margin: "6px 0 0" }}>
            {RATIO_CAVEAT}
          </p>
        ) : null}
      </div>

      <hr className="em-divider" />

      <DietFilter value={filters.diet} onChange={(diet) => update({ diet })} />

      <hr className="em-divider" />

      <CategoryFilterGroups
        available={availableCategories}
        counts={categoryCounts}
        chosen={filters.categories}
        onChange={(categories) => update({ categories })}
      />

      <hr className="em-divider" />

      {MIN_SCORE_FILTERS.map(({ key, label }) => (
        <MinScoreSlider
          key={key}
          label={label}
          value={filters[key]}
          onChange={(value) => update({ [key]: value })}
        />
      ))}

      <hr className="em-divider" />

      {allergenControl}
    </ChoiceFields>
  );
}

function FilterRail({
  open,
  results,
  onReset,
  onClose,
  children,
}: {
  /** Bare i layouter der filteret ligger bak en knapp. */
  open: boolean;
  /** Teksten på knappen som lukker filteret. */
  results: string;
  onReset: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  useRoomBelow(card);
  useScrollHints(scroller);
  return (
    <aside className="emd-rail lx-filter" id="filter" data-open={open}>
      {/* Kortrammen er fast (klippes aldri); .emd-rail__scroll er child-div-en som scroller internt. */}
      <div className="em-card emd-rail__card" ref={card}>
        <div className="emd-rail__scroll lx-scrollhints" ref={scroller}>
          <div className="emd-rail__scrollinner">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <strong style={{ fontSize: 14 }}>Filtrer og sorter</strong>
              <button type="button" className="em-linkbtn" onClick={onReset}>
                Nullstill
              </button>
            </div>
            {children}{" "}
            <button
              type="button"
              className="lx-only em-btn em-btn--primary lx-filter__done"
              onClick={onClose}
            >
              {results}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

/** Filteret som et eget vindu på mobil, så lista bak blir stående der den er. */
function FilterWindow({
  results,
  onReset,
  onClose,
  children,
}: {
  results: string;
  onReset: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Sheet
      full
      title="Filtrer og sorter"
      headRight={
        <button type="button" className="em-linkbtn lx-filterwindow__reset" onClick={onReset}>
          Nullstill
        </button>
      }
      footer={
        <button type="button" className="em-btn em-btn--primary em-btn--block" onClick={onClose}>
          {results}
        </button>
      }
      onClose={onClose}
    >
      <div className="lx-filterwindow">{children}</div>
    </Sheet>
  );
}

interface ActiveFilter {
  key: string;
  label: string;
  remove: () => void;
}

const MINIMUM_LABELS = {
  minHealth: "Helse",
  minEnvironment: "Miljø",
  minEthics: "Etikk",
} as const satisfies Partial<Record<keyof Filters, string>>;

/** Filtrene som er på, så de kan vises og fjernes uten å åpne filterpanelet. */
function activeFilters({
  filters,
  setFilters,
  targetKcal,
  setTargetKcal,
  excludedAllergens,
  toggleAllergen,
}: {
  filters: Filters;
  setFilters: (filters: Filters) => void;
  targetKcal: number | null;
  setTargetKcal: (value: number | null) => void;
  excludedAllergens: readonly Allergen[];
  toggleAllergen: (allergen: Allergen) => void;
}): ActiveFilter[] {
  const categories = RECIPE_CATEGORY_DIMENSIONS.flatMap(({ key, categories }) => {
    const chosen: readonly string[] = filters.categories[key];
    return categories
      .filter(({ id }) => chosen.includes(id))
      .map(({ id, label }) => ({
        key: `${key}-${id}`,
        label,
        remove: () =>
          setFilters({
            ...filters,
            categories: {
              ...filters.categories,
              [key]: chosen.filter((other) => other !== id),
            } as RecipeCategories,
          }),
      }));
  });
  const minimums = Object.entries(MINIMUM_LABELS).flatMap(([field, label]) =>
    filters[field as keyof typeof MINIMUM_LABELS] > 0
      ? [{ key: field, label, remove: () => setFilters({ ...filters, [field]: 0 }) }]
      : [],
  );
  return [
    ...categories,
    ...minimums,
    ...(targetKcal === null
      ? []
      : [{ key: "kcal", label: `${targetKcal} kcal`, remove: () => setTargetKcal(null) }]),
    ...excludedAllergens.map((allergen) => ({
      key: `allergen-${allergen}`,
      label: `Uten ${ALLERGEN_LABELS_NB[allergen].toLowerCase()}`,
      remove: () => toggleAllergen(allergen),
    })),
  ];
}

export function RecipesList({
  items,
  initialQuery,
  serverInitial,
  ingredients,
}: {
  items: RecipeListItem[];
  initialQuery: string;
  serverInitial: ServerPreferences | null;
  /** Søkbare ingredienser for «legg til ingrediens å unngå»-modalen. */
  ingredients: IngredientSearchItem[];
}) {
  const [q, setQ] = useState(initialQuery);
  const {
    prefs,
    update: updatePrefs,
    flush: flushPrefs,
    remember,
    setRemember,
    ready,
  } = usePreferences(serverInitial);
  // Memoisert på de primitive feltene, ellers lages et nytt objekt hver render og
  // `results`-memoet under treffer aldri cachen (re-sortering på hvert tastetrykk).
  const { meals, servingRoles, dishTypes, diet, minHealth, minEnvironment, minWelfare, minEthics } =
    prefs.recipeFilters;
  const filters: Filters = useMemo(
    () => ({
      categories: savedCategoryChoices({ meals, servingRoles, dishTypes }),
      diet,
      minHealth,
      minEnvironment,
      minWelfare,
      minEthics,
    }),
    [meals, servingRoles, dishTypes, diet, minHealth, minEnvironment, minWelfare, minEthics],
  );
  const setFilters = ({ categories, ...others }: Filters) =>
    updatePrefs({ recipeFilters: { ...prefs.recipeFilters, ...others, ...categories } });
  // Sortering og kcal-mål huskes som de øvrige filtrene (innlogget bruker / localStorage).
  const sortKey = prefs.recipeFilters.sort;
  const setSortKey = (key: SortKey) =>
    updatePrefs({ recipeFilters: { ...prefs.recipeFilters, sort: key } });
  const sortDir = prefs.recipeFilters.sortDir;
  const setSortDir = (dir: RecipeSortDirection) =>
    updatePrefs({ recipeFilters: { ...prefs.recipeFilters, sortDir: dir } });
  const targetKcal = prefs.recipeFilters.targetKcal;
  const setTargetKcal = (value: number | null) =>
    updatePrefs({ recipeFilters: { ...prefs.recipeFilters, targetKcal: value } });
  // «Bruk som standard»: huk av for at kcal-målet skal anvendes automatisk i oppskriftene.
  const applyKcalAsDefault = prefs.recipeFilters.applyTargetKcalAsDefault;
  const setApplyKcalAsDefault = (value: boolean) =>
    updatePrefs({ recipeFilters: { ...prefs.recipeFilters, applyTargetKcalAsDefault: value } });
  // Allergen-/ingrediensutelatelser (satt i profilen) skjuler matchende retter SOM STANDARD; brukeren
  // kan avsløre dem igjen. Eldre lagrede preferanser kan mangle feltene, derfor `?? []`.
  const exclusion = useMemo(
    () => ({
      excludedAllergens: prefs.ingredients.excludedAllergens ?? [],
      excludedIngredientIds: prefs.ingredients.excludedIngredientIds ?? [],
    }),
    [prefs.ingredients.excludedAllergens, prefs.ingredients.excludedIngredientIds],
  );
  const [showExcluded, setShowExcluded] = useState(false);
  const { matching, counts } = useMemo(
    () => filterRecipes(items, { query: q, filters, exclusion, showExcluded }),
    [items, q, filters, exclusion, showExcluded],
  );
  const availableCategories = useMemo(
    () => countRecipeCategories(items, NO_RECIPE_CATEGORIES),
    [items],
  );
  const allResults = useMemo(
    () => sortRecipes(matching, sortKey, sortDir, targetKcal),
    [matching, sortKey, sortDir, targetKcal],
  );
  const { visible, hidden } = useMemo(
    () => partitionByExclusions(allResults, exclusion),
    [allResults, exclusion],
  );
  // «Vis allergeninfo» (oppskriftsfilteret): når på vises allergen-piller på kortene. Lokal visnings-
  // tilstand (som showExcluded) – av som standard, ikke lagret i preferansene.
  const [showAllergenInfo, setShowAllergenInfo] = useState(false);
  const results = showExcluded ? allResults : visible;

  // Allergen-/ingrediensutelatelser kan redigeres direkte fra filteret (også for ikke-innloggede,
  // som da huskes i localStorage når «Husk mine preferanser» er på). Samme kontroll i «Hva kan jeg lage?».
  const setIngredientPrefs = (patch: Partial<PersistedPreferences["ingredients"]>) =>
    updatePrefs({ ingredients: { ...prefs.ingredients, ...patch } });
  const toggleAllergen = (allergen: Allergen) =>
    setIngredientPrefs({
      excludedAllergens: exclusion.excludedAllergens.includes(allergen)
        ? exclusion.excludedAllergens.filter((current) => current !== allergen)
        : [...exclusion.excludedAllergens, allergen],
    });
  const addExcludedIngredient = (id: string) => {
    if (exclusion.excludedIngredientIds.includes(id)) return;
    setIngredientPrefs({ excludedIngredientIds: [...exclusion.excludedIngredientIds, id] });
  };
  const removeExcludedIngredient = (id: string) =>
    setIngredientPrefs({
      excludedIngredientIds: exclusion.excludedIngredientIds.filter((current) => current !== id),
    });

  const [filterOpen, setFilterOpen] = useState(false);
  const active = activeFilters({
    filters,
    setFilters,
    targetKcal,
    setTargetKcal,
    excludedAllergens: exclusion.excludedAllergens,
    toggleAllergen,
  });

  const opensWindow = useLayoutVariant("filter-mobile") === "window";
  const inWindow = filterOpen && opensWindow && window.matchMedia("(max-width: 860px)").matches;
  const filterFrame = {
    results: `Vis ${results.length} ${results.length === 1 ? "oppskrift" : "oppskrifter"}`,
    onReset: () => setFilters(DEFAULT_FILTERS),
    onClose: () => setFilterOpen(false),
  };
  const filterFields = (
    <FilterFields
      ready={ready}
      filters={filters}
      setFilters={setFilters}
      remember={remember}
      setRemember={setRemember}
      sortKey={sortKey}
      setSortKey={setSortKey}
      sortDir={sortDir}
      setSortDir={setSortDir}
      targetKcal={targetKcal}
      setTargetKcal={setTargetKcal}
      flushKcal={flushPrefs}
      applyKcalAsDefault={applyKcalAsDefault}
      setApplyKcalAsDefault={setApplyKcalAsDefault}
      availableCategories={availableCategories}
      categoryCounts={counts}
      allergenControl={
        <AllergenFilterControl
          ingredients={ingredients}
          excludedAllergens={exclusion.excludedAllergens}
          excludedIngredientIds={exclusion.excludedIngredientIds}
          onToggleAllergen={toggleAllergen}
          onAddIngredient={addExcludedIngredient}
          onRemoveIngredient={removeExcludedIngredient}
          remember={remember}
          setRemember={setRemember}
          showAllergenInfo={showAllergenInfo}
          setShowAllergenInfo={setShowAllergenInfo}
        />
      }
    />
  );

  return (
    <div className="emd-page lx-page lx-page--recipes">
      <div className="emd-pagehead">
        <div>
          <h1 className="emd-h1">
            <Icon name="book" size={26} />
            Oppskrifter
          </h1>
          <p className="em-muted" style={{ fontSize: 14, marginTop: 6 }}>
            {results.length} {results.length === 1 ? "oppskrift" : "oppskrifter"}
          </p>
        </div>
      </div>

      <div className="lx-searchrow" style={{ marginBottom: 18 }}>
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
        <div className="lx-only lx-toolbar">
          <button
            type="button"
            className="em-btn em-btn--ghost em-btn--sm lx-toolbar__open"
            aria-expanded={filterOpen}
            aria-controls="filter"
            aria-label={`Filtrer og sorter${active.length > 0 ? `, ${active.length} valgt` : ""}`}
            onClick={() => setFilterOpen(!filterOpen)}
          >
            <span>
              Filtrer<span className="lx-toolbar__more"> og sorter</span>
              {active.length > 0 ? ` (${active.length})` : ""}
            </span>
            <Icon name="chevronDown" size={14} />
          </button>
          {active.length > 0 ? (
            <div className="lx-toolbar__chips">
              {active.map(({ key, label, remove }) => (
                <button
                  key={key}
                  type="button"
                  className="em-filterchip lx-toolbar__active"
                  aria-label={`Fjern filteret ${label}`}
                  onClick={remove}
                >
                  {label}
                  <Icon name="close" size={11} />
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="emd-list">
        {inWindow ? (
          <FilterWindow {...filterFrame}>{filterFields}</FilterWindow>
        ) : (
          <FilterRail open={filterOpen} {...filterFrame}>
            {filterFields}
          </FilterRail>
        )}
        <div className="emd-listmain">
          {hidden.length > 0 ? (
            <div
              className="em-card em-card--pad"
              style={{
                marginBottom: 12,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                fontSize: 13,
              }}
            >
              <span className="em-muted">
                {showExcluded
                  ? `Viser ${hidden.length} ${hidden.length === 1 ? "rett" : "retter"} du vanligvis filtrerer bort.`
                  : `${hidden.length} ${hidden.length === 1 ? "rett er" : "retter er"} skjult fordi de har, eller kan ha, allergener eller ingredienser du unngår.`}
              </span>
              <button
                type="button"
                className="em-linkbtn"
                onClick={() => setShowExcluded((v) => !v)}
              >
                {showExcluded ? "Skjul dem" : "Vis dem likevel"}
              </button>
            </div>
          ) : null}
          {results.length === 0 ? (
            hidden.length > 0 ? null : (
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
            )
          ) : (
            <div className="emd-cards lx-cards">
              {results.map((recipe) => (
                <RecipeCard
                  key={recipe.slug}
                  href={`/oppskrifter/${recipe.slug}`}
                  title={recipe.title}
                  description={recipe.description}
                  meta={metaFor(recipe, energyScaleFactor(targetKcal, recipe.energyPerServingKcal))}
                  chips={recipe.dietChips}
                  rating={recipe.rating}
                  scores={recipe.scores}
                  allergens={recipe.allergens}
                  showAllergens={showAllergenInfo}
                  imageUrl={recipe.imageUrl}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
