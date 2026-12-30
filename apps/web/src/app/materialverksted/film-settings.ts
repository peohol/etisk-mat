import type { FilmOptions } from "./engine/film";
import { paramsOf, type Config } from "./settings";

/** Kornet slik oppsettet har det, eller `null` når det er slått av. */
export function filmOptions(config: Config): FilmOptions | null {
  if (!config.film.on) return null;
  const { strength, scale, clump, tonal, chroma, protect, seed } = paramsOf(
    config,
    config.film.material,
  );
  return { strength, radius: scale, clump, tonal, chroma, protect, seed };
}
