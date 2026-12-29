import { foldDiacritics } from "./common";

/** Ordene i et navn, uten store bokstaver, aksenter og tegn. */
function searchWords(text: string): string[] {
  return foldDiacritics(text.toLowerCase().normalize("NFC").replaceAll("œ", "oe"))
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0);
}

/** En navneliste det kan søkes i, f.eks. radene i en kildetabell. */
export interface NameSearchIndex<T> {
  search(query: string, limit?: number): T[];
}

/**
 * Søk på navn i en kildetabell der hovedleddet står før første komma («Honey, …»). Alle søkeordene må
 * finnes i navnet, som starten på et ord. Rangert: hovedledd som er nettopp søkeordene først, så hele ord,
 * så korte navn. Bare et søkeresultat; om raden passer, er en faglig vurdering.
 */
export function nameSearchIndex<T>(
  items: readonly T[],
  namesOf: (item: T) => readonly string[],
  codeOf: (item: T) => string,
): NameSearchIndex<T> {
  const index = items.map((item) => {
    const names = namesOf(item);
    return {
      item,
      heads: names.map((name) => searchWords(name.split(",")[0] ?? "").join(" ")),
      words: searchWords(names.join(" ")),
    };
  });
  return {
    search(query, limit = 20) {
      const wanted = searchWords(query);
      if (wanted.length === 0) return [];
      return index
        .filter(({ words }) =>
          wanted.every((word) => words.some((candidate) => candidate.startsWith(word))),
        )
        .map(({ item, heads, words }) => ({
          item,
          exactHead: heads.includes(wanted.join(" ")) ? 1 : 0,
          wholeWords: wanted.filter((word) => words.includes(word)).length,
          length: words.length,
        }))
        .sort(
          (a, b) =>
            b.exactHead - a.exactHead ||
            b.wholeWords - a.wholeWords ||
            a.length - b.length ||
            codeOf(a.item).localeCompare(codeOf(b.item)),
        )
        .slice(0, limit)
        .map(({ item }) => item);
    },
  };
}
