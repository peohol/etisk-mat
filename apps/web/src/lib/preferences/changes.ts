import { currentSortKey } from "@etisk-mat/domain";
import type {
  DeviceChange,
  IngredientPreferences,
  PreferenceChange,
  PreferenceChangeLog,
  RecipeFilterPreferences,
  SubstitutionRule,
  UserPreferences,
} from "@etisk-mat/domain";
import { DEFAULT_PREFERENCES, type PersistedPreferences } from "./types";

/* Preferansene som enkeltvalg («unngå melk», «sorter etter helse»). Klienten lagrer bare valgene
   leseren faktisk gjorde, og tjeneren legger dem oppå det kontoen har. Da kan ikke en side som har
   stått åpen, slette et valg som er gjort på en annen enhet. Samme regel brukes begge steder. */

/** Lister i ingrediensvalgene, og navnet de har i en endring. */
const AVOIDED = {
  allergen: "excludedAllergens",
  ingredient: "excludedIngredientIds",
  category: "excludedCategories",
} as const satisfies Record<string, keyof IngredientPreferences>;

type Choices = Map<string, unknown>;

function toChoices(prefs: PersistedPreferences): Choices {
  const choices: Choices = new Map();
  for (const [name, field] of Object.entries(AVOIDED)) {
    for (const id of prefs.ingredients[field] ?? []) choices.set(`${name}:${id}`, true);
  }
  for (const rule of prefs.ingredients.substitutions) {
    choices.set(`swap:${rule.fromCategory ?? ""}:${rule.fromIngredientId ?? ""}`, rule);
  }
  for (const id of prefs.pantryIngredientIds) choices.set(`pantry:${id}`, true);
  for (const [field, value] of Object.entries(prefs.recipeFilters)) {
    choices.set(`filter:${field}`, value);
  }
  return choices;
}

function fromChoices(choices: Choices): PersistedPreferences {
  const named = (name: string) =>
    [...choices]
      .filter(([key]) => key.startsWith(`${name}:`))
      .map(([key, value]) => [key.slice(name.length + 1), value] as const);
  const ids = (name: string) => named(name).map(([id]) => id);
  return {
    pantryIngredientIds: ids("pantry"),
    ingredients: {
      ...(Object.fromEntries(
        Object.entries(AVOIDED).map(([name, field]) => [field, ids(name)]),
      ) as Pick<IngredientPreferences, (typeof AVOIDED)[keyof typeof AVOIDED]>),
      substitutions: named("swap").map(([, rule]) => rule as SubstitutionRule),
    },
    recipeFilters: currentRecipeFilters(Object.fromEntries(named("filter"))),
  };
}

/** Lagrede filtervalg slik de leses i dag: nye felt får standardverdien, og sorteringer som er tatt ut, byttes. */
export function currentRecipeFilters(
  saved: Partial<RecipeFilterPreferences> | undefined,
): RecipeFilterPreferences {
  const filters = { ...DEFAULT_PREFERENCES.recipeFilters, ...saved };
  return { ...filters, sort: currentSortKey(filters.sort) as RecipeFilterPreferences["sort"] };
}

/** Filtre har alltid en verdi (også `null`, «ikke satt»); alt annet er enten valgt eller ikke. */
const isFilter = (key: string) => key.startsWith("filter:");

/** Allergener, ingredienser, kategorier og bytter: valg som ikke skal forsvinne uten at leseren gjør det. */
export const isAvoidance = (key: string) => !isFilter(key) && !key.startsWith("pantry:");

/** Valgene som skiller `after` fra `before`. */
export function diffPreferences(
  before: PersistedPreferences,
  after: PersistedPreferences,
): PreferenceChange {
  const old = toChoices(before);
  const next = toChoices(after);
  const change: PreferenceChange = {};
  for (const [key, value] of next) {
    if (JSON.stringify(old.get(key)) !== JSON.stringify(value)) change[key] = value;
  }
  for (const key of old.keys()) if (!next.has(key)) change[key] = null;
  return change;
}

/** Legger ett sett valg oppå preferansene. */
export function applyChange(
  prefs: PersistedPreferences,
  change: PreferenceChange,
): PersistedPreferences {
  const choices = toChoices(prefs);
  for (const [key, value] of Object.entries(change)) {
    if (value === null && !isFilter(key)) choices.delete(key);
    else choices.set(key, value);
  }
  return fromChoices(choices);
}

/**
 * Den delen av `change` som fortsatt gjelder, gitt hva kontoen har registrert etter at leseren så
 * den. Et valg som alt er lagret, gjøres ikke om igjen. Har en annen enhet endret samme valg imens,
 * vinner det som unngår mest: et allergen kan legges til, men ikke tas bort.
 */
export function outstandingChange(
  log: PreferenceChangeLog,
  device: string,
  { seq, basedOn, change }: DeviceChange,
): PreferenceChange {
  return Object.fromEntries(
    Object.entries(change).filter(([key, value]) => {
      const last = log[key];
      if (!last) return true;
      if (last.device === device) return last.seq < seq;
      return value !== null || Date.parse(last.at) <= Date.parse(basedOn);
    }),
  );
}

/** Kontoen etter at valgene fra én enhet er lagt til. Tidspunktet er alltid nyere enn forrige lagring. */
export function withDeviceChanges(
  account: UserPreferences,
  device: string,
  changes: readonly DeviceChange[],
  now = Date.now(),
): UserPreferences {
  const at = new Date(Math.max(now, Date.parse(account.updatedAt) + 1)).toISOString();
  let next = { ...account, updatedAt: at };
  for (const sent of changes) {
    const change = outstandingChange(next.ingredientChanges, device, sent);
    const logged = Object.keys(change)
      .filter(isAvoidance)
      .map((key) => [key, { at, device, seq: sent.seq }]);
    next = {
      ...next,
      ...applyChange(next, change),
      ingredientChanges: { ...next.ingredientChanges, ...Object.fromEntries(logged) },
    };
  }
  return next;
}
