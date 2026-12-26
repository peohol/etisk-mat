"use client";

import type { PreferenceChange } from "@etisk-mat/domain";
import { applyChange } from "./changes";
import { DEFAULT_PREFERENCES, type PersistedPreferences } from "./types";

export const LOCAL_PREFERENCES_KEY = "etiskmat.preferences.v1";
const REMEMBER_KEY = "etiskmat.remember.v1";
const DEVICE_KEY = "etiskmat.device.v1";
const CHOICE_NUMBER_KEY = "etiskmat.choice-number.v1";

/** Reserve når nettleseren nekter lagring (privat modus e.l.): valgene varer så lenge fanen er åpen. */
const memory = new Map<string, string>();

/** Lagring på enheten. Feiler aldri: uten localStorage brukes minnet i fanen. */
export const deviceStorage = {
  get(key: string): string | null {
    const kept = memory.get(key);
    if (kept !== undefined) return kept;
    try {
      return typeof window === "undefined" ? null : window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(key, value);
      memory.delete(key);
    } catch {
      memory.set(key, value);
    }
  },
  remove(key: string): void {
    memory.delete(key);
    try {
      if (typeof window !== "undefined") window.localStorage.removeItem(key);
    } catch {
      // Ingenting er lagret der.
    }
  },
};

/** Tilfeldig navn på enheten, så kontoen kan skille valgene herfra fra valg gjort andre steder. */
export function deviceId(): string {
  const known = deviceStorage.get(DEVICE_KEY);
  if (known) return known;
  const created = Array.from({ length: 2 }, () => Math.random().toString(36).slice(2)).join("");
  deviceStorage.set(DEVICE_KEY, created);
  return created;
}

/** Nummer på neste valg på enheten. Stiger alltid, også når klokken på enheten stilles tilbake. */
export function nextChoiceNumber(): number {
  const last = Number(deviceStorage.get(CHOICE_NUMBER_KEY)) || 0;
  const next = Math.max(Date.now(), last + 1);
  deviceStorage.set(CHOICE_NUMBER_KEY, String(next));
  return next;
}

/** «Husk mine preferanser» (enhetslokalt valg). Default: huskes. */
export function readRemember(): boolean {
  return deviceStorage.get(REMEMBER_KEY) !== "false";
}

export function writeRemember(remember: boolean): void {
  deviceStorage.set(REMEMBER_KEY, remember ? "true" : "false");
}

/** Leser lokalt lagrede preferanser (eller null hvis ingen/ugyldig). */
export function readLocalPreferences(): PersistedPreferences | null {
  try {
    const raw = deviceStorage.get(LOCAL_PREFERENCES_KEY);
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

/** Legger valgene oppå det som alt er lagret (en annen fane kan ha lagret imens). */
export function saveLocalChange(change: PreferenceChange): void {
  deviceStorage.set(
    LOCAL_PREFERENCES_KEY,
    JSON.stringify(applyChange(readLocalPreferences() ?? DEFAULT_PREFERENCES, change)),
  );
}

export function clearLocalPreferences(): void {
  deviceStorage.remove(LOCAL_PREFERENCES_KEY);
}
