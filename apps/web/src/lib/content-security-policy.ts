/* Hva nettleseren får laste og kjøre på sidene (CSP). Bygges i middleware, for hver side får sin egen nonce. */

/** Forespørselsheaderen som gir rot-layouten nonce-en til det innebygde skriptet. */
export const NONCE_HEADER = "x-nonce";

export function createNonce(): string {
  return btoa(crypto.randomUUID());
}

function originOf(url: string | undefined): string[] {
  try {
    return url ? [new URL(url).origin] : [];
  } catch {
    return [];
  }
}

/**
 * Bare skript med sidens nonce kjører, og det de selv laster inn. Skript som er smuglet inn i en side, gjør det
 * ikke. Stiler må ha 'unsafe-inline', for appen bruker `style`-attributter overalt, og de kan ikke ha nonce.
 *
 * @param storageUrl Supabase, som viser bildeforslag i admin rett fra lageret.
 * @param development `next dev` bruker eval og WebSocket.
 */
export function contentSecurityPolicy(
  nonce: string,
  { storageUrl, development = false }: { storageUrl?: string; development?: boolean } = {},
): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...(development ? ["'unsafe-eval'"] : []),
    ],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "blob:", "data:", ...originOf(storageUrl)],
    "connect-src": ["'self'", ...(development ? ["ws:"] : [])],
    "base-uri": ["'self'"],
    "object-src": ["'none'"],
    "frame-ancestors": ["'none'"],
    "form-action": ["'self'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => [name, ...values].join(" "))
    .join("; ");
}
