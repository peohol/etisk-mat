"use client";

import { createContext, useContext } from "react";
import type { PersistedPreferences } from "@/lib/preferences/types";

/* Layoutverkstedets eksempler (bare i prototypen): de ekte komponentene med tenkte valg. Inni et eksempel lagres
   ingenting, verken på kontoen eller i nettleseren. */

export interface Example {
  preferences?: PersistedPreferences;
}

export const ExampleContext = createContext<Example | null>(null);

/** Eksemplet komponenten vises i, eller `null` i den vanlige appen. */
export const useExample = () => useContext(ExampleContext);
