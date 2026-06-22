"use client";

import { DEFAULT_PREFERENCES, type PersistedPreferences } from "./types";

const PREFS_KEY = "etiskmat.preferences.v1";
const REMEMBER_KEY = "etiskmat.remember.v1";

/** «Husk mine preferanser» (enhetslokalt valg). Default: huskes. */
export function readRemember(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(REMEMBER_KEY) !== "false";
  } catch {
    return true;
  }
}

export function writeRemember(remember: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(REMEMBER_KEY, remember ? "true" : "false");
  } catch {
    // localStorage utilgjengelig (privat modus e.l.) – ignorer.
  }
}

/** Leser lokalt lagrede preferanser (eller null hvis ingen/ugyldig). */
export function readLocalPreferences(): PersistedPreferences | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedPreferences>;
    return {
      pantryIngredientIds: parsed.pantryIngredientIds ?? [],
      // Slå sammen med standardene, så eldre lagrede data får nye felt (f.eks. excludedAllergens).
      ingredients: { ...DEFAULT_PREFERENCES.ingredients, ...parsed.ingredients },
      recipeFilters: { ...DEFAULT_PREFERENCES.recipeFilters, ...parsed.recipeFilters },
    };
  } catch {
    return null;
  }
}

export function writeLocalPreferences(prefs: PersistedPreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignorer
  }
}

export function clearLocalPreferences(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PREFS_KEY);
  } catch {
    // ignorer
  }
}
