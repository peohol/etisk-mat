"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { z } from "zod";
import { VISION_IDS } from "./vision";
import { READER_VIEW_COOKIE } from "./frame-boot";
import { isChanged, presetSetup, type Setup } from "./presets";
import {
  decodeSetups,
  favoritesSchema,
  MAX_NAME,
  setupSchema,
  SHARE_PARAM,
  type Favorite,
} from "./share";

/* Det verkstedet husker i nettleseren: de to oppsettene man sammenligner, hvor man var, og favorittene. */

/** Nytt navn når det kommer et nytt forslag, så det er det man ser først. */
const SESSION_KEY = "etiskmat:skarer:okt1";
const FAVORITES_KEY = "etiskmat:skarer:favoritter";

export const WIDTHS = [
  { id: "fit", label: "Hele flaten", pixels: null },
  { id: "small", label: "Liten mobil (360)", pixels: 360 },
  { id: "phone", label: "Mobil (390)", pixels: 390 },
  { id: "tablet", label: "Nettbrett (768)", pixels: 768 },
  { id: "desktop", label: "PC (1280)", pixels: 1280 },
  { id: "wide", label: "Bred PC (1600)", pixels: 1600 },
] as const;
export const ZOOMS = [1, 1.5, 2] as const;

const sessionSchema = z.object({
  setups: z.tuple([setupSchema, setupSchema]),
  active: z.union([z.literal(0), z.literal(1)]),
  split: z.boolean(),
  screen: z.string(),
  recipe: z.string().nullable(),
  width: z.enum(["fit", "small", "phone", "tablet", "desktop", "wide"]),
  zoom: z.number(),
  vision: z.enum(VISION_IDS),
});
export type Session = z.infer<typeof sessionSchema>;

const FIRST_VISIT: Session = {
  setups: [presetSetup("today"), presetSetup("best")],
  active: 1,
  split: false,
  screen: "forside",
  recipe: null,
  width: "fit",
  zoom: 1,
  vision: "normal",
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
  const [shared] = decodeSetups(url.searchParams.get(SHARE_PARAM) ?? "");
  if (url.searchParams.has(SHARE_PARAM)) {
    url.searchParams.delete(SHARE_PARAM);
    window.history.replaceState(window.history.state, "", url);
  }
  if (!shared || shared.name || !isChanged(shared)) return shared ?? null;
  return { ...shared, name: "Delt oppsett" };
}

const READER_VIEW_SECONDS = 120;
const setReaderView = (seconds: number) => {
  document.cookie = `${READER_VIEW_COOKIE}=1; path=/; SameSite=Lax; max-age=${seconds}`;
};

/** Leservisningen gjelder bare mens verkstedet er åpent, så en administrator har tilgangen sin ellers. */
function useReaderView() {
  // Må være satt før den første rammen lastes.
  useLayoutEffect(() => {
    const start = () => setReaderView(READER_VIEW_SECONDS);
    const stop = () => setReaderView(0);
    start();
    const timer = window.setInterval(start, (READER_VIEW_SECONDS / 2) * 1000);
    window.addEventListener("pageshow", start);
    window.addEventListener("pagehide", stop);
    window.addEventListener("focus", start);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pageshow", start);
      window.removeEventListener("pagehide", stop);
      window.removeEventListener("focus", start);
      stop();
    };
  }, []);
}

/** `null` til nettleserens lagring er lest. */
export function useSession() {
  useReaderView();
  const [session, setSession] = useState<Session | null>(null);
  useEffect(() => {
    const saved = read(SESSION_KEY, sessionSchema) ?? FIRST_VISIT;
    const shared = takeSharedSetup();
    const first: Session = shared
      ? { ...saved, active: 1, setups: [saved.setups[0], shared] }
      : saved;
    setSession((current) => current ?? first);
  }, []);
  useEffect(() => {
    if (session) write(SESSION_KEY, session);
  }, [session]);
  const update = useCallback((change: (session: Session) => Partial<Session>) => {
    setSession((current) => (current ? { ...current, ...change(current) } : current));
  }, []);
  return [session, update] as const;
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

export function useFavorites() {
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  useEffect(() => setFavorites(read(FAVORITES_KEY, favoritesSchema) ?? []), []);

  const store = (next: Favorite[]): boolean => {
    setFavorites(next);
    return write(FAVORITES_KEY, next);
  };
  const names = favorites.map(({ name }) => name);
  return {
    favorites,
    /** Samme navn erstatter den gamle favoritten. */
    save: (name: string, { base, config }: Setup) =>
      store(
        names.includes(name)
          ? favorites.map((favorite) =>
              favorite.name === name ? { ...favorite, base, config } : favorite,
            )
          : [...favorites, { id: crypto.randomUUID(), name, base, config }],
      ),
    /** Legger til flere på én gang, og gir dem ledige navn. */
    add: (setups: readonly Setup[]) => {
      const taken = [...names];
      return store([
        ...favorites,
        ...setups.map(({ base, name, config }) => {
          const free = freeName(name ?? "Uten navn", taken);
          taken.push(free);
          return { id: crypto.randomUUID(), name: free, base, config };
        }),
      ]);
    },
    rename: (id: string, name: string) =>
      store(
        favorites.map((favorite) =>
          favorite.id === id
            ? {
                ...favorite,
                name: freeName(
                  name,
                  names.filter((taken) => taken !== favorite.name),
                ),
              }
            : favorite,
        ),
      ),
    remove: (id: string) => store(favorites.filter((favorite) => favorite.id !== id)),
  };
}
export type Favorites = ReturnType<typeof useFavorites>;
