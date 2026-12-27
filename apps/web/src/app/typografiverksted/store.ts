"use client";

import { useCallback, useEffect, useState } from "react";
import { z } from "zod";
import { isSameConfig, presetSetup, PRESETS, type Setup } from "./config";
import { decodeSetup, favoritesSchema, setupSchema, SHARE_PARAM, type Favorite } from "./share";

/* Det verkstedet husker i nettleseren: de to oppsettene man sammenligner, hvor man var, og favorittene. */

const SESSION_KEY = "etiskmat:typografi:okt";
const FAVORITES_KEY = "etiskmat:typografi:favoritter";

export const WIDTHS = [
  { id: "fit", label: "Hele flaten", pixels: null },
  { id: "phone", label: "Mobil (390)", pixels: 390 },
  { id: "tablet", label: "Nettbrett (768)", pixels: 768 },
  { id: "desktop", label: "PC (1120)", pixels: 1120 },
] as const;
export const ZOOMS = [1, 1.5, 2] as const;

const sessionSchema = z.object({
  setups: z.tuple([setupSchema, setupSchema]),
  active: z.union([z.literal(0), z.literal(1)]),
  split: z.boolean(),
  screen: z.string(),
  recipe: z.string().nullable(),
  width: z.enum(["fit", "phone", "tablet", "desktop"]),
  zoom: z.number(),
});
export type Session = z.infer<typeof sessionSchema>;

const FIRST_VISIT: Session = {
  setups: [presetSetup("today"), presetSetup("a")],
  active: 1,
  split: false,
  screen: "forside",
  recipe: null,
  width: "fit",
  zoom: 1,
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
  const shared = decodeSetup(url.searchParams.get(SHARE_PARAM) ?? "");
  if (url.searchParams.has(SHARE_PARAM)) {
    url.searchParams.delete(SHARE_PARAM);
    window.history.replaceState(window.history.state, "", url);
  }
  if (!shared || shared.name || isSameConfig(shared.config, PRESETS[shared.base].config))
    return shared;
  return { ...shared, name: "Delt oppsett" };
}

/** `null` til nettleserens lagring er lest. */
export function useSession() {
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

export function useFavorites() {
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  useEffect(() => setFavorites(read(FAVORITES_KEY, favoritesSchema) ?? []), []);

  const store = (next: Favorite[]): boolean => {
    setFavorites(next);
    return write(FAVORITES_KEY, next);
  };
  return {
    favorites,
    /** Samme navn erstatter den gamle favoritten. */
    save: (name: string, { base, config }: Setup) =>
      store([
        ...favorites.filter((favorite) => favorite.name !== name),
        { id: `${Date.now()}`, name, base, config },
      ]),
    remove: (id: string) => store(favorites.filter((favorite) => favorite.id !== id)),
  };
}
