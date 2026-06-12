/**
 * Deterministiske fingeravtrykk-nøkler for dedup-forfilteret (ADR 0052 steg 3).
 *
 * Bevisst LESBARE normaliserte nøkler i stedet for hash: ingen kollisjoner, enkle å feilsøke,
 * og de kan indekseres direkte (`RecipeCandidate.fingerprint` / `RejectedCandidate.fingerprint`).
 * Rene strengoperasjoner – ingen avhengigheter, trygt i alle miljøer.
 */

/**
 * Normalisert URL-nøkkel: små bokstaver, uten protokoll/www/query/fragment/avsluttende skråstrek.
 * Eksakt treff betyr «samme kildeside» → forkastes i forfilteret (duplicate_prefilter).
 */
export function normalizeSourceUrlKey(sourceUrl: string): string {
  const url = new URL(sourceUrl);
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname.replace(/\/+$/, "").toLowerCase();
  return `url:${host}${path}`;
}

/**
 * Normalisert tittel-nøkkel: små bokstaver, uten tegnsetting, med enkelt mellomrom.
 * Brukes til å HENTE sammenligningskandidater for den semantiske dedup-vurderingen –
 * tittellikhet alene forkaster ikke (to ulike kilder kan begge ha «lasagne»).
 */
export function normalizeTitleKey(title: string): string {
  const normalized = title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
  return `tittel:${normalized}`;
}
