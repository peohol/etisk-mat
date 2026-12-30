"use client";

import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { presetSetup, RECOMMENDED, type Setup } from "./presets";
import { decodeSetups, MAX_NAME, nameSchema, setupSchema, SHARE_PARAM } from "./share";
import { SCREEN_IDS } from "./screens";

/* Det verkstedet husker i nettleseren: hvor man var, de to oppsettene man sammenligner, og de man har lagret. */

const SESSION_KEY = "etiskmat:materialer:okt";
const SAVED_KEY = "etiskmat:materialer:lagret";

export const VIEWS = { samples: "Prøver", use: "I bruk", combos: "Kombinasjoner" } as const;
export type ViewId = keyof typeof VIEWS;
export const WIDTHS = {
  fit: { label: "Hele flaten", pixels: null },
  narrow: { label: "Smal mobil (320)", pixels: 320 },
  phone: { label: "Mobil (390)", pixels: 390 },
  tablet: { label: "Nettbrett (768)", pixels: 768 },
  desktop: { label: "PC (1280)", pixels: 1280 },
  wide: { label: "Bred PC (1600)", pixels: 1600 },
} as const;
export type WidthId = keyof typeof WIDTHS;

const keys = <T extends object>(source: T) => Object.keys(source) as [keyof T & string];
const sessionSchema = z.object({
  view: z.enum(keys(VIEWS)),
  setups: z.tuple([setupSchema, setupSchema]),
  active: z.union([z.literal(0), z.literal(1)]),
  split: z.boolean(),
  screen: z.enum(SCREEN_IDS),
  width: z.enum(keys(WIDTHS)),
  dark: z.boolean(),
  textures: z.boolean(),
});
export type Session = z.infer<typeof sessionSchema>;

const FIRST_VISIT: Session = {
  view: "use",
  setups: [presetSetup("today"), presetSetup(RECOMMENDED)],
  active: 1,
  split: false,
  screen: "list",
  width: "fit",
  dark: false,
  textures: true,
};

function read<T>(key: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>): T | null {
  try {
    const result = schema.safeParse(JSON.parse(window.localStorage.getItem(key) ?? "null"));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
/** `false` når nettleseren ikke lar oss lagre, for eksempel i privat modus. */
function write(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Tar imot et delt oppsett fra adressen, og rydder adressen så en ny lasting ikke overskriver nye valg. */
function takeSharedSetup(): Setup | null {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(SHARE_PARAM)) return null;
  const [shared] = decodeSetups(url.searchParams.get(SHARE_PARAM) ?? "");
  url.searchParams.delete(SHARE_PARAM);
  window.history.replaceState(window.history.state, "", url);
  return shared ? { ...shared, name: shared.name ?? "Delt oppsett" } : null;
}

/** `null` til nettleserens lagring er lest. */
export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  useEffect(() => {
    const saved = read(SESSION_KEY, sessionSchema) ?? FIRST_VISIT;
    const shared = takeSharedSetup();
    setSession(
      (current) =>
        current ??
        (shared ? { ...saved, view: "use", active: 1, setups: [saved.setups[0], shared] } : saved),
    );
  }, []);
  useEffect(() => {
    if (session) write(SESSION_KEY, session);
  }, [session]);
  const update = useCallback((change: (session: Session) => Partial<Session>) => {
    setSession((current) => (current ? { ...current, ...change(current) } : current));
  }, []);
  const reset = useCallback(() => setSession(FIRST_VISIT), []);
  return { session, update, reset };
}

/** Et ledig navn, som «Søndag 2» når «Søndag» er tatt. */
export function freeName(name: string, taken: readonly string[]): string {
  if (!taken.includes(name)) return name;
  for (let number = 2; ; number += 1) {
    const suffix = ` ${number}`;
    const candidate = name.slice(0, MAX_NAME - suffix.length) + suffix;
    if (!taken.includes(candidate)) return candidate;
  }
}

/** Lagrede verdier. Endringer bygger på det som ligger lagret nå, så to åpne faner ikke sletter for hverandre. */
function useStored<T>(key: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>, empty: T) {
  const [value, setValue] = useState(empty);
  useEffect(() => {
    const load = () => setValue((current) => read(key, schema) ?? current);
    const onOtherTab = (event: StorageEvent) => {
      if (event.key === key) load();
    };
    load();
    window.addEventListener("storage", onOtherTab);
    return () => window.removeEventListener("storage", onOtherTab);
  }, [key, schema]);
  const change = (next: (current: T) => T): boolean => {
    const changed = next(read(key, schema) ?? value);
    setValue(changed);
    return write(key, changed);
  };
  return [value, change] as const;
}

const savedSchema = z.array(
  z.object({ id: z.string(), setup: setupSchema.extend({ name: nameSchema }) }),
);
export type Saved = z.infer<typeof savedSchema>[number];
const NO_SAVED: Saved[] = [];

const namesOf = (saved: readonly Saved[]) => saved.map(({ setup }) => setup.name);

export function useSavedSetups() {
  const [saved, change] = useStored(SAVED_KEY, savedSchema, NO_SAVED);
  return {
    saved,
    /** Samme navn erstatter det gamle oppsettet. */
    save: (name: string, setup: Setup) => {
      const named = { ...setup, name };
      return change((current) =>
        namesOf(current).includes(name)
          ? current.map((item) => (item.setup.name === name ? { ...item, setup: named } : item))
          : [...current, { id: crypto.randomUUID(), setup: named }],
      );
    },
    /** Legger til flere på én gang, og gir dem ledige navn. */
    add: (setups: readonly Setup[]) =>
      change((current) => {
        const taken = namesOf(current);
        return [
          ...current,
          ...setups.map((setup) => {
            const name = freeName(setup.name ?? "Uten navn", taken);
            taken.push(name);
            return { id: crypto.randomUUID(), setup: { ...setup, name } };
          }),
        ];
      }),
    rename: (id: string, wanted: string) =>
      change((current) => {
        const name = freeName(wanted, namesOf(current.filter((item) => item.id !== id)));
        return current.map((item) =>
          item.id === id ? { ...item, setup: { ...item.setup, name } } : item,
        );
      }),
    remove: (id: string) => change((current) => current.filter((item) => item.id !== id)),
  };
}
export type SavedSetups = ReturnType<typeof useSavedSetups>;
