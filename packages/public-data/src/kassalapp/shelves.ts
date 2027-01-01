import type { KassalappProduct } from "./api";

/** Ledd i nettadressen som ikke sier noe om varen. */
const GENERIC_URL_FOLDER = /^(?:no|nettbutikk|varer|products?)$/iu;

/** Mappene i butikkens nettadresse, uten selve varen: «…/barneprodukter/barnemat/bulgur-123». */
function urlFolders(url: string | undefined): string[] {
  const path = /^https?:\/\/[^/]+\/([^?#]*)/u.exec(url?.trim() ?? "")?.[1] ?? "";
  return path
    .split("/")
    .filter((folder) => folder.length > 0)
    .slice(0, -1)
    .filter((folder) => !GENERIC_URL_FOLDER.test(folder));
}

/**
 * Hyllene varen står i: Kassalapps kategorier, som mangler for mange varer, og mappene i butikkens
 * nettadresse, som da ofte sier det samme (#641).
 */
export function productShelves({
  category,
  url,
}: Pick<KassalappProduct, "category" | "url">): string[] {
  return [...(category ?? []).map(({ name }) => name), ...urlFolders(url)];
}
