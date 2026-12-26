"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { deletePreferences } from "@/app/konto/preferences-actions";
import {
  choicesMissingFrom,
  flushChoices,
  forgetChoices,
  pendingChoicesKey,
  recordChoice,
  saveChoices,
} from "./account-choices";
import {
  LOCAL_PREFERENCES_KEY,
  clearLocalPreferences,
  readLocalPreferences,
  readRemember,
  writeLocalPreferences,
  writeRemember,
} from "./local";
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
  const [prefs, setPrefs] = useState<PersistedPreferences>(serverInitial ?? DEFAULT_PREFERENCES);
  const [remember, setRememberState] = useState(true);
  const [ready, setReady] = useState(false);
  // Fersk referanse, så to valg rett etter hverandre bygger på hverandre.
  const prefsRef = useRef(prefs);
  // Kontoen slik den var da siden ble laget. Komponenten lages på nytt for hver side.
  const [account] = useState(serverInitial);

  const apply = useCallback((patch: Partial<PersistedPreferences>) => {
    prefsRef.current = { ...prefsRef.current, ...patch };
    setPrefs(prefsRef.current);
  }, []);

  useEffect(() => {
    /** Valg som er gjort på enheten, men som siden ikke har med seg. */
    const missing = () => (account ? choicesMissingFrom(account) : readLocalPreferences());
    const remembered = readRemember();
    setRememberState(remembered);
    const patch = remembered ? missing() : null;
    if (patch) {
      apply(patch);
      if (account) saveChoices(account.userId);
    }
    setReady(true);

    // En annen fane kan ha lagret nye valg, og «tilbake» kan vise siden slik den var før valget.
    const sync = () => {
      const latest = readRemember() ? missing() : null;
      if (latest) apply(latest);
    };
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
  }, [account, apply]);

  const persist = useCallback(
    (patch: Partial<PersistedPreferences>) => {
      if (account) {
        recordChoice(account, patch);
        // Allergener, utelatelser og bytter brukes også på tjeneren, og skal på plass straks.
        saveChoices(account.userId, patch.ingredients ? 0 : ACCOUNT_SAVE_DELAY_MS);
      } else {
        writeLocalPreferences(patch);
      }
    },
    [account],
  );

  const update = useCallback(
    (patch: Partial<PersistedPreferences>) => {
      apply(patch);
      if (readRemember()) persist(patch);
    },
    [apply, persist],
  );

  const setRemember = useCallback(
    (value: boolean) => {
      setRememberState(value);
      writeRemember(value);
      if (value) {
        persist(prefsRef.current); // begynn å huske gjeldende valg
      } else if (account) {
        forgetChoices(account.userId);
        void deletePreferences();
      } else {
        clearLocalPreferences();
      }
    },
    [persist, account],
  );

  return { prefs, update, flush: flushChoices, remember, setRemember, ready };
}
