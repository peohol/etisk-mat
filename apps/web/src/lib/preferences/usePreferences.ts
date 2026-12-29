"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PreferenceChange } from "@etisk-mat/domain";
import { deletePreferences } from "@/app/konto/preferences-actions";
import { useExample } from "@/lib/example";
import {
  flushChoices,
  forgetChoices,
  pendingChoicesKey,
  recordChoice,
  saveChoices,
  withMissingChoices,
} from "./account-choices";
import {
  LOCAL_PREFERENCES_KEY,
  clearLocalPreferences,
  readLocalPreferences,
  readRemember,
  saveLocalChange,
  writeRemember,
} from "./local";
import { diffPreferences, isAvoidance } from "./changes";
import { DEFAULT_PREFERENCES, type PersistedPreferences, type ServerPreferences } from "./types";

export interface UsePreferences {
  prefs: PersistedPreferences;
  /**
   * Oppdater preferanser. Når «husk» er på, er valget skrevet på enheten før kallet returnerer, så
   * det gjelder på neste side uansett hvor fort leseren går videre.
   */
  update: (patch: Partial<PersistedPreferences>) => void;
  /** Lagre straks det som venter på å bli lagret på kontoen. */
  flush: () => void;
  remember: boolean;
  setRemember: (value: boolean) => void;
  /**
   * True når lagrede valg er lest inn. Før det skal valgfeltene være slått av (`ChoiceFields`), for
   * et kryss som settes før siden er klar, blir ellers stående uten å virke.
   */
  ready: boolean;
}

/** Filtre og tall lagres på kontoen etter en liten pause, så hvert tastetrykk ikke gir en lagring. */
const ACCOUNT_SAVE_DELAY_MS = 600;

/**
 * Auto-lagrende preferanse-hook. Innlogget (`serverInitial` er kontoens lagrede valg): synkes til
 * Supabase, på tvers av enheter. Utlogget (null): localStorage. «Husk mine preferanser» (lokalt valg)
 * styrer om noe lagres; skrus den av, glemmes alt.
 */
export function usePreferences(serverInitial: ServerPreferences | null): UsePreferences {
  const example = useExample();
  const [prefs, setPrefs] = useState<PersistedPreferences>(
    example?.preferences ?? serverInitial ?? DEFAULT_PREFERENCES,
  );
  const [remember, setRememberState] = useState(true);
  const [ready, setReady] = useState(false);
  // Fersk referanse, så to valg rett etter hverandre bygger på hverandre.
  const prefsRef = useRef(prefs);
  // Kontoen slik den var da siden ble laget. Komponenten lages på nytt for hver side.
  const [account] = useState(serverInitial);

  const show = useCallback((next: PersistedPreferences) => {
    prefsRef.current = next;
    setPrefs(next);
  }, []);

  useEffect(() => {
    if (example) {
      setReady(true);
      return;
    }
    /** Tar med valg som er gjort på enheten, men som siden ikke har med seg. */
    const sync = () => {
      if (!readRemember()) return;
      const latest = account
        ? withMissingChoices(account, prefsRef.current)
        : readLocalPreferences();
      if (latest) show(latest);
    };
    setRememberState(readRemember());
    sync();
    if (account && readRemember()) saveChoices(account.userId);
    setReady(true);

    // En annen fane kan ha lagret nye valg, og «tilbake» kan vise siden slik den var før valget.
    const key = account ? pendingChoicesKey(account.userId) : LOCAL_PREFERENCES_KEY;
    const onStorage = (event: StorageEvent) => {
      if (event.key === key) sync();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) sync();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [account, show, example]);

  const persist = useCallback(
    (change: PreferenceChange) => {
      const keys = Object.keys(change);
      if (keys.length === 0 || example) return;
      if (account) {
        recordChoice(account, change);
        // Allergener, utelatelser og bytter brukes også på tjeneren, og skal på plass straks.
        saveChoices(account.userId, keys.some(isAvoidance) ? 0 : ACCOUNT_SAVE_DELAY_MS);
      } else {
        saveLocalChange(change);
      }
    },
    [account, example],
  );

  const update = useCallback(
    (patch: Partial<PersistedPreferences>) => {
      const before = prefsRef.current;
      const after = { ...before, ...patch };
      show(after);
      if (readRemember()) persist(diffPreferences(before, after));
    },
    [show, persist],
  );

  const setRemember = useCallback(
    (value: boolean) => {
      setRememberState(value);
      if (example) return;
      writeRemember(value);
      if (value) {
        // Begynn å huske gjeldende valg.
        persist(diffPreferences(DEFAULT_PREFERENCES, prefsRef.current));
      } else if (account) {
        forgetChoices(account.userId);
        void deletePreferences();
      } else {
        clearLocalPreferences();
      }
    },
    [persist, account, example],
  );

  return { prefs, update, flush: flushChoices, remember, setRemember, ready };
}
