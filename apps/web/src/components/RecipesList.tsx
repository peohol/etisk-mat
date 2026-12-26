"use client";

import { ChoiceFields } from "@/components/ChoiceFields";
import { useMemo, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  NO_RECIPE_CATEGORIES,
  countRecipeCategories,
  matchesRecipeCategories,
  savedCategoryChoices,
} from "@etisk-mat/domain";
import type {
  Allergen,
  RecipeAllergens,
  RecipeCategories,
  RecipeCategoryCounts,
  RecipeSortKey,
  RecipeSortDirection,
  Score,
  ScoreDimension,
} from "@etisk-mat/domain";
import {
  EmptyState,
  Icon,
  Tooltip,
  displayedRatingAverage,
  displayedScoreValue,
  scaleColor,
  scoreState,
} from "@etisk-mat/ui";
import { RecipeCard } from "@/components/RecipeCard";
import type { RecipeCardChip } from "@/components/RecipeCard";
import { CategoryFilterGroups } from "@/components/CategoryFilterGroups";
import { AllergenFilterControl } from "@/components/AllergenFilterControl";
import { usePreferences } from "@/lib/preferences/usePreferences";
import type { PersistedPreferences, ServerPreferences } from "@/lib/preferences/types";
import type { IngredientSearchItem } from "@/lib/search-data";
import { partitionByExclusions, type ExclusionPrefs } from "@/lib/exclusions";
import { priceEstimateDisplay, priceEstimateLabel } from "@/lib/format-price";
import { roundToSignificantDigits } from "@/lib/format-quantity";
import { energyScaleFactor } from "@/lib/energy-scaling";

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
  /** Måltid, serveringsrolle og rettstype (#825). Mangler til oppskriften er kategorisert. */
  categories?: RecipeCategories;
  scores: Score[];
  dietChips: RecipeCardChip[];
  rating?: { average: number; count: number };
  healthValue: number | null;
  searchText: string;
  /** Distinkte ingrediens-id-er i retten (for «unngå bestemte ingredienser»-filteret). */
  ingredientIds: string[];
  /** Allergenene i retten, også de som varierer mellom merker eller er ukjente. */
  allergens: RecipeAllergens;
  /** Miniatyrbilde (ADR 0150) – vises nederst på kortet når det finnes. */
  imageUrl?: string;
}

function metaFor(item: RecipeListItem, scale = 1): { icon: "clock" | "price"; label: string }[] {
  const meta: { icon: "clock" | "price"; label: string }[] = [];
  if (item.totalTimeMinutes != null)
    meta.push({ icon: "clock", label: `${item.totalTimeMinutes} min` });
  const price = priceEstimateLabel(item, scale);
  if (price != null) meta.push({ icon: "price", label: `${price} per porsjon` });
  return meta;
}

/** Filter-delmengde (kategorier/min-skårer). Sortering og kcal-mål huskes separat på recipeFilters. */
export interface Filters {
  categories: RecipeCategories;
  minHealth: number;
  minEnvironment: number;
  minEthics: number;
}

const DEFAULT_FILTERS: Filters = {
  categories: NO_RECIPE_CATEGORIES,
  minHealth: 0,
  minEnvironment: 0,
  minEthics: 0,
};

/**
 * Sorteringsnøkler (domenet er kilde til sannhet). «ratio-*» = skår per krone («mest mulig
 * helse/miljø/etikk for pengene»). Pris og ratioene bruker det kcal-skalerte kr/porsjon-estimatet,
 * så de følger kcal-målet i søket.
 */
export type SortKey = RecipeSortKey;
type SortDir = RecipeSortDirection;

const SORT_OPTIONS: [SortKey, string][] = [
  ["relevance", "Relevans"],
  ["rating", "Brukervurdering"],
  ["price", "Pris"],
  ["health", "Helseskår"],
  ["environment", "Miljøskår"],
  ["ethics", "Etikkskår"],
  ["ratio-health", "Helse per krone"],
  ["ratio-environment", "Miljø per krone"],
  ["ratio-ethics", "Etikk per krone"],
];

/** Skårverdi (0–100) for en dimensjon, eller null om den mangler/ikke er vurdert. */
function dimensionValue(item: RecipeListItem, dimension: ScoreDimension): number | null {
  return scoreState(item.scores.find((s) => s.dimension === dimension)).value ?? null;
}

/**
 * Verdien en oppskrift sorteres på. `value` er det AVRUNDEDE tallet slik det vises (ingen falsk
 * presisjon: to oppskrifter som vises likt, rangeres likt). `preliminary` = bygger på en foreløpig
 * skår (lav sikkerhet) og sorteres etter de sikre.
 */
export interface SortValue {
  value: number;
  preliminary: boolean;
}

/** Skåren slik den vises («~72»), eller null når den mangler. */
function dimensionSortValue(item: RecipeListItem, dimension: ScoreDimension): SortValue | null {
  const state = scoreState(item.scores.find((s) => s.dimension === dimension));
  const value = displayedScoreValue(state);
  return value == null ? null : { value, preliminary: state.kind === "preliminary" };
}

/**
 * Kcal-skalert kr/porsjon slik det vises (avrundet etter `format-price.ts`). Et spenn sorteres på
 * midten av de viste endene, så like etiketter («ca. 20—30 kr») gir samme verdi. Null uten pris.
 */
function displayedPrice(item: RecipeListItem, targetKcal: number | null): number | null {
  const shown = priceEstimateDisplay(
    item,
    energyScaleFactor(targetKcal, item.energyPerServingKcal),
  );
  return shown == null ? null : (shown.low + shown.high) / 2;
}

/** Tallet en oppskrift sorteres på for en gitt nøkkel. `null` = mangler → havner bakerst. */
export function sortMetric(
  item: RecipeListItem,
  key: SortKey,
  targetKcal: number | null,
): SortValue | null {
  switch (key) {
    case "rating":
      return item.rating && item.rating.count > 0
        ? { value: displayedRatingAverage(item.rating.average), preliminary: false }
        : null;
    case "price": {
      const price = displayedPrice(item, targetKcal);
      return price == null ? null : { value: price, preliminary: false };
    }
    case "health":
    case "environment":
    case "ethics":
      return dimensionSortValue(item, key);
    case "ratio-health":
    case "ratio-environment":
    case "ratio-ethics": {
      // Skår per krone deler to usikre anslag. Vi deler de viste tallene og runder kvotienten grovt
      // (to gjeldende siffer), så bare tydelige forskjeller gir ulik rang (se RATIO_CAVEAT).
      const score = dimensionSortValue(item, key.slice("ratio-".length) as ScoreDimension);
      const price = displayedPrice(item, targetKcal);
      if (score == null || price == null || price <= 0) return null;
      return {
        value: roundToSignificantDigits(score.value / price, 2),
        preliminary: score.preliminary,
      };
    }
    default:
      return null;
  }
}

/** Forbehold som vises når man sorterer på skår per krone. */
const RATIO_CAVEAT =
  "Grovt anslag: skåren deles på en usikker pris, så små forskjeller i rekkefølgen betyr lite.";

/** Rekkefølge uavhengig av retning: sikre verdier først, så foreløpige, så manglende. */
function sortTier(value: SortValue | null): number {
  if (value == null) return 2;
  return value.preliminary ? 1 : 0;
}

const titleCollator = new Intl.Collator("nb-NO");

/**
 * Sorterer etter valgt nøkkel/retning på de viste (avrundede) verdiene. Sikre verdier kommer før
 * foreløpige og manglende uansett retning; like verdier ordnes etter tittel (stabil rekkefølge).
 * «relevance» beholder rekkefølgen.
 */
export function sortRecipes(
  list: RecipeListItem[],
  key: SortKey,
  dir: SortDir,
  targetKcal: number | null,
): RecipeListItem[] {
  if (key === "relevance") return list;
  return list
    .map((item) => ({ item, metric: sortMetric(item, key, targetKcal) }))
    .sort((a, b) => {
      const tier = sortTier(a.metric) - sortTier(b.metric);
      if (tier !== 0) return tier;
      if (a.metric && b.metric && a.metric.value !== b.metric.value)
        return dir === "asc" ? a.metric.value - b.metric.value : b.metric.value - a.metric.value;
      return titleCollator.compare(a.item.title, b.item.title);
    })
    .map(({ item }) => item);
}

function matchesSearchAndScores(item: RecipeListItem, query: string, filters: Filters): boolean {
  if (query && !item.searchText.includes(query)) return false;
  if (filters.minHealth > 0 && (item.healthValue == null || item.healthValue < filters.minHealth))
    return false;
  if (filters.minEnvironment > 0) {
    const env = dimensionValue(item, "environment");
    if (env == null || env < filters.minEnvironment) return false;
  }
  if (filters.minEthics > 0) {
    const ethics = dimensionValue(item, "ethics");
    if (ethics == null || ethics < filters.minEthics) return false;
  }
  return true;
}

/**
 * Oppskriftene som passer søket og filtrene, og antall treff per kategori. Tallene regnes av de samme
 * oppskriftene leseren ser: retter som er skjult av allergenvalgene, telles bare når de vises likevel.
 */
export function filterRecipes(
  items: readonly RecipeListItem[],
  {
    query,
    filters,
    exclusion,
    showExcluded,
  }: { query: string; filters: Filters; exclusion: ExclusionPrefs; showExcluded: boolean },
): { matching: RecipeListItem[]; counts: RecipeCategoryCounts } {
  const q = query.trim().toLowerCase();
  const others = items.filter((item) => matchesSearchAndScores(item, q, filters));
  const counted = showExcluded ? others : partitionByExclusions(others, exclusion).visible;
  return {
    matching: others.filter((item) => matchesRecipeCategories(item.categories, filters.categories)),
    counts: countRecipeCategories(counted, filters.categories),
  };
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

function FilterRail({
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
  sortDir: SortDir;
  setSortDir: (dir: SortDir) => void;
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
    <aside className="emd-rail">
      {/* Kortrammen er fast (klippes aldri); .emd-rail__scroll er child-div-en som scroller internt. */}
      <div className="em-card emd-rail__card">
        <div className="emd-rail__scroll">
          <div className="emd-rail__scrollinner">
            <ChoiceFields ready={ready}>
              <div
                style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
              >
                <strong style={{ fontSize: 14 }}>Filtrer og sorter</strong>
                <button
                  type="button"
                  className="em-linkbtn"
                  onClick={() => setFilters(DEFAULT_FILTERS)}
                >
                  Nullstill
                </button>
              </div>

              <label className="em-checkrow" style={{ fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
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
                    setTargetKcal(
                      event.target.value === "" || !Number.isFinite(n) || n <= 0 ? null : n,
                    );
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

              <CategoryFilterGroups
                available={availableCategories}
                counts={categoryCounts}
                chosen={filters.categories}
                onChange={(categories) => update({ categories })}
              />

              <hr className="em-divider" />

              <MinScoreSlider
                label="Minimum helseskår"
                value={filters.minHealth}
                onChange={(value) => update({ minHealth: value })}
              />
              <MinScoreSlider
                label="Minimum miljøskår"
                value={filters.minEnvironment}
                onChange={(value) => update({ minEnvironment: value })}
              />
              <MinScoreSlider
                label="Minimum etikkskår"
                value={filters.minEthics}
                onChange={(value) => update({ minEthics: value })}
              />

              <hr className="em-divider" />

              {allergenControl}
            </ChoiceFields>{" "}
          </div>
        </div>
      </div>
    </aside>
  );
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
  const { meals, servingRoles, dishTypes, minHealth, minEnvironment, minEthics } =
    prefs.recipeFilters;
  const filters: Filters = useMemo(
    () => ({
      categories: savedCategoryChoices({ meals, servingRoles, dishTypes }),
      minHealth,
      minEnvironment,
      minEthics,
    }),
    [meals, servingRoles, dishTypes, minHealth, minEnvironment, minEthics],
  );
  const setFilters = ({ categories, ...minimums }: Filters) =>
    updatePrefs({ recipeFilters: { ...prefs.recipeFilters, ...minimums, ...categories } });
  // Sortering og kcal-mål huskes som de øvrige filtrene (innlogget bruker / localStorage).
  const sortKey = prefs.recipeFilters.sort;
  const setSortKey = (key: SortKey) =>
    updatePrefs({ recipeFilters: { ...prefs.recipeFilters, sort: key } });
  const sortDir = prefs.recipeFilters.sortDir;
  const setSortDir = (dir: SortDir) =>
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

  return (
    <div className="emd-page">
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
        <FilterRail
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
            <div className="emd-cards">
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
