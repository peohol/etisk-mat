/**
 * Saniterer et «kom tilbake hit»-mål (`neste`/`next`) før vi redirecter etter innlogging.
 * Tillater KUN interne stier med én ledende skråstrek – «//evil.com» er protokoll-relativt og
 * «https://…» er en ekstern URL, begge avvises for å hindre åpen redirect. Tomt/ugyldig → fallback.
 */
export function safeNextPath(raw: string | null | undefined, fallback = "/konto"): string {
  if (!raw) return fallback;
  return raw.startsWith("/") && !raw.startsWith("//") ? raw : fallback;
}
