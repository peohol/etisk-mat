/**
 * Deterministiske fingeravtrykk-nøkler for dedup-forfilteret (ADR 0052 steg 3).
 *
 * Bevisst LESBARE normaliserte nøkler i stedet for hash: ingen kollisjoner, enkle å feilsøke,
 * og de kan indekseres direkte (`RecipeCandidate.fingerprint` / `RejectedCandidate.fingerprint`).
 * Rene strengoperasjoner – ingen avhengigheter, trygt i alle miljøer.
 */

/** Sporingsparametre som strippes fra URL-nøkkelen (utm*-prefiks + kjente enkeltnavn). */
const TRACKING_PARAM_PREFIX = /^(utm|_ga|_gl)/i;
const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "ref",
  "ref_src",
]);

/**
 * Normalisert URL-nøkkel: små bokstaver, uten protokoll/www/fragment/avsluttende skråstrek.
 * Query-parametre BEHOLDES (sortert deterministisk) fordi noen kilder identifiserer oppskriften
 * via query (f.eks. `/oppskrift?id=123`); kun kjente sporingsparametre strippes. Eksakt treff
 * betyr «samme kildeside» → forkastes i forfilteret (duplicate_prefilter).
 */
export function normalizeSourceUrlKey(sourceUrl: string): string {
  const url = new URL(sourceUrl);
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname.replace(/\/+$/, "").toLowerCase();
  const params = [...url.searchParams.entries()]
    .filter(
      ([key]) => !TRACKING_PARAM_PREFIX.test(key) && !TRACKING_PARAMS.has(key.toLowerCase()),
    )
    .map(([key, value]) => [key.toLowerCase(), value] as const)
    // Deterministisk, locale-uavhengig sortering på nøkkel, så verdi.
    .sort(([aKey, aValue], [bKey, bValue]) =>
      aKey < bKey ? -1 : aKey > bKey ? 1 : aValue < bValue ? -1 : aValue > bValue ? 1 : 0,
    )
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  return params ? `url:${host}${path}?${params}` : `url:${host}${path}`;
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
