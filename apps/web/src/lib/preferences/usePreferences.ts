"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { deletePreferences, savePreferences } from "@/app/konto/preferences-actions";
import {
  clearLocalPreferences,
  readLocalPreferences,
  readRemember,
  writeLocalPreferences,
  writeRemember,
} from "./local";
import { DEFAULT_PREFERENCES, type PersistedPreferences } from "./types";

export interface UsePreferencesOptions {
  isLoggedIn: boolean;
  /** Serverlagrede preferanser (kun innlogget), lastet server-side. */
  serverInitial: PersistedPreferences | null;
}

export interface UsePreferences {
  prefs: PersistedPreferences;
  /** Oppdater preferanser; auto-lagres (debounced) når «husk» er på. */
  update: (patch: Partial<PersistedPreferences>) => void;
  remember: boolean;
  setRemember: (value: boolean) => void;
  /** True når initial lasting (server/localStorage) er ferdig – unngår å lagre defaults over ekte data. */
  ready: boolean;
}

const SAVE_DEBOUNCE_MS = 600;

/**
 * Auto-lagrende preferanse-hook. Innlogget: synkes til Supabase (på tvers av enheter). Ellers:
 * localStorage. «Husk mine preferanser» (lokalt valg) styrer om noe lagres; skrus den av, glemmes alt.
 */
export function usePreferences({
  isLoggedIn,
  serverInitial,
}: UsePreferencesOptions): UsePreferences {
  const [prefs, setPrefs] = useState<PersistedPreferences>(serverInitial ?? DEFAULT_PREFERENCES);
  const [remember, setRememberState] = useState(true);
  const [ready, setReady] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Initial lasting (klient): innlogget bruker serverdata; ellers localStorage.
  useEffect(() => {
    setRememberState(readRemember());
    if (!isLoggedIn) {
      const local = readLocalPreferences();
      if (local) setPrefs(local);
    }
    setReady(true);
  }, [isLoggedIn]);

  const persist = useCallback(
    (next: PersistedPreferences) => {
      if (isLoggedIn) {
        void savePreferences({
          recipeFilters: next.recipeFilters,
          ingredients: next.ingredients,
          pantryIngredientIds: next.pantryIngredientIds,
        });
      } else {
        writeLocalPreferences(next);
      }
    },
    [isLoggedIn],
  );

  const update = useCallback(
    (patch: Partial<PersistedPreferences>) => {
      setPrefs((prev) => {
        const next = { ...prev, ...patch };
        if (remember && ready) {
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => persist(next), SAVE_DEBOUNCE_MS);
        }
        return next;
      });
    },
    [persist, remember, ready],
  );

  const setRemember = useCallback(
    (value: boolean) => {
      setRememberState(value);
      writeRemember(value);
      // Avbryt en ev. planlagt debounce-lagring, så den ikke gjenoppretter det vi nettopp glemte.
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      if (value) {
        persist(prefs); // begynn å huske gjeldende valg
      } else if (isLoggedIn) {
        void deletePreferences();
      } else {
        clearLocalPreferences();
      }
    },
    [persist, prefs, isLoggedIn],
  );

  return { prefs, update, remember, setRemember, ready };
}
