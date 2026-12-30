"use client";

import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { FAMILY_IDS, MOTIF_IDS } from "./drawings";
import { presetSetup, type Setup } from "./presets";
import { decodeSetups, MAX_NAME, nameSchema, setupSchema, SHARE_PARAM } from "./share";
import { SITUATION_IDS } from "./situations";

/* Det verkstedet husker i nettleseren: hvor man var, de to oppsettene man sammenligner, og favorittene. */

const SESSION_KEY = "etiskmat:illustrasjoner:okt";
const SAVED_KEY = "etiskmat:illustrasjoner:lagret";
const STARS_KEY = "etiskmat:illustrasjoner:stjerner";

export const VIEWS = { gallery: "Galleri", use: "I bruk", overview: "Oversikt" } as const;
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
export const ZOOMS = [1, 1.5, 2] as const;
export const BACKGROUNDS = {
  havre: { label: "Havre (siden)", color: "#f4f1e8" },
  kort: { label: "Lys (kort)", color: "#fffdf7" },
  hvit: { label: "Hvit", color: "#ffffff" },
  sand: { label: "Sand", color: "#e8e3d6" },
  skog: { label: "Grønn", color: "#2f6656" },
} as const;
export type BackgroundId = keyof typeof BACKGROUNDS;

const keys = <T extends object>(source: T) => Object.keys(source) as [keyof T & string];
const gallerySchema = z.object({
  family: z.enum(["all", ...FAMILY_IDS]),
  motif: z.enum(["all", ...MOTIF_IDS]),
  by: z.enum(["family", "motif"]),
  size: z.number().min(48).max(360),
  background: z.enum(keys(BACKGROUNDS)),
  gray: z.boolean(),
  starred: z.boolean(),
});
export type GalleryState = z.infer<typeof gallerySchema>;
const sessionSchema = z.object({
  view: z.enum(keys(VIEWS)),
  setups: z.tuple([setupSchema, setupSchema]),
  active: z.union([z.literal(0), z.literal(1)]),
  split: z.boolean(),
  situation: z.enum(SITUATION_IDS),
  width: z.enum(keys(WIDTHS)),
  zoom: z.number(),
  gallery: gallerySchema,
});
export type Session = z.infer<typeof sessionSchema>;

const FIRST_VISIT: Session = {
  view: "gallery",
  setups: [presetSetup("today"), presetSetup("mine")],
  active: 1,
  split: false,
  situation: "handleliste",
  width: "fit",
  zoom: 1,
  gallery: {
    family: "all",
    motif: "all",
    by: "family",
    size: 168,
    background: "havre",
    gray: false,
    starred: false,
  },
};

/** På en mobil skal det være plass til to tegninger i bredden. */
const firstVisit = (): Session =>
  window.matchMedia("(max-width: 860px)").matches
    ? { ...FIRST_VISIT, gallery: { ...FIRST_VISIT.gallery, size: 112 } }
    : FIRST_VISIT;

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
    const saved = read(SESSION_KEY, sessionSchema) ?? firstVisit();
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
  const reset = useCallback(() => setSession(firstVisit()), []);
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

const starsSchema = z.array(z.string());
const NO_STARS: string[] = [];
/** Favorittillustrasjonene, som «d/pot». */
export function useStars() {
  const [stars, change] = useStored(STARS_KEY, starsSchema, NO_STARS);
  return {
    stars,
    toggle: (id: string) =>
      change((current) =>
        current.includes(id) ? current.filter((star) => star !== id) : [...current, id],
      ),
  };
}
export type Stars = ReturnType<typeof useStars>;
