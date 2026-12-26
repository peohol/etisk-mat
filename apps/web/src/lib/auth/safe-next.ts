/**
 * Saniterer et «kom tilbake hit»-mål (`neste`/`next`) før vi redirecter etter innlogging.
 * Tillater KUN interne stier med én ledende skråstrek – «//evil.com» er protokoll-relativt og
 * «https://…» er en ekstern URL, begge avvises for å hindre åpen redirect. Tomt/ugyldig → fallback.
 *
 * Backslash avvises helt: nettlesere normaliserer «\» til «/», så «/\evil.com» ville blitt
 * protokoll-relativt («//evil.com» → https://evil.com/) og omgått sjekken. Interne stier trenger
 * aldri backslash, så vi forkaster alt som inneholder det. Det samme gjelder kontrolltegn, som nettlesere
 * fjerner når de leser adressen.
 */
export function safeNextPath(raw: string | null | undefined, fallback = "/konto"): string {
  if (!raw || /[\\\p{Cc}]/u.test(raw)) return fallback;
  return raw.startsWith("/") && !raw.startsWith("//") ? raw : fallback;
}
