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
  /**
   * Oppdater preferanser; auto-lagres (debounced) når «husk» er på. Sett `immediate: true` for å
   * lagre med en gang (uten debounce) – brukes for valg som leses på tvers av sider (f.eks. standard
   * kcal-mål), slik at de er lagret før brukeren rekker å navigere til en oppskrift.
   */
  update: (patch: Partial<PersistedPreferences>, immediate?: boolean) => void;
  /** Tøm en ev. ventende debounce-lagring og lagre gjeldende preferanser umiddelbart. */
  flush: () => void;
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
  // Fersk referanse til gjeldende preferanser, så `flush()` lagrer det siste uten å re-bindes.
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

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
    (patch: Partial<PersistedPreferences>, immediate = false) => {
      setPrefs((prev) => {
        const next = { ...prev, ...patch };
        if (remember && ready) {
          if (timer.current) clearTimeout(timer.current);
          if (immediate) {
            // Lagre med en gang (kryss-side-valg som standard kcal-mål må være på plass før navigering).
            timer.current = null;
            persist(next);
          } else {
            timer.current = setTimeout(() => persist(next), SAVE_DEBOUNCE_MS);
          }
        }
        return next;
      });
    },
    [persist, remember, ready],
  );

  const flush = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (remember && ready) persist(prefsRef.current);
  }, [persist, remember, ready]);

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

  return { prefs, update, flush, remember, setRemember, ready };
}
