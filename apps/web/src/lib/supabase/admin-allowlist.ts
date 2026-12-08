// Ren admin-allowlist-logikk uten next/*-avhengigheter, så den trygt kan importeres BÅDE i
// Edge-middleware og i server-komponenter/-actions. Ikke legg inn next/headers- eller
// next/navigation-import her (det ville bryte middleware-bunten).

/** Allowlist av admin-e-poster fra `ADMIN_EMAILS` (komma-/mellomrom-separert, små bokstaver). */
export function adminEmailAllowlist(): string[] {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(/[,\s]+/)
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.length > 0);
}

/** Er Supabase i bruk i dette miljøet? (noen URL satt). Uten URL = lokal/CI dev-modus. */
export function isSupabaseDeployment(): boolean {
  return Boolean(process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL);
}

/** Er e-posten (om noen) en autorisert admin? Ren funksjon for gjenbruk i middleware og actions. */
export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return adminEmailAllowlist().includes(email.toLowerCase());
}

/**
 * Hele siden er inntil videre stengt for visning: kun innlogget admin får se noe. Disse stiene må
 * likevel forbli åpne for at innlogging skal virke i det hele tatt – ellers kunne ingen logge inn:
 *   - `/konto`  : innloggings-/kontosiden (og server actions som poster tilbake til den)
 *   - `/auth/*` : auth-flyten (bekreftelseslenke, tilbakekall, passord-reset)
 *   - `/robots.txt` : så søkeroboter får et rent «ikke indekser» i stedet for en redirect
 *   - `/api/agent`, `/api/mcp[/<nøkkel>]` : agent-API-et (ADR 0177) har egen autentisering med
 *                     agentnøkkel og avviser alt uten gyldig nøkkel; en redirect til innlogging ville
 *                     bare ødelegge klienten
 * Alt annet krever innlogget admin. Ren funksjon (ingen next/*-avhengigheter) så den kan brukes i
 * Edge-middleware.
 */
export function isPublicWhenSiteClosed(pathname: string): boolean {
  return (
    pathname === "/konto" ||
    pathname.startsWith("/konto/") ||
    pathname === "/auth" ||
    pathname.startsWith("/auth/") ||
    pathname === "/robots.txt" ||
    pathname === "/api/agent" ||
    pathname === "/api/mcp" ||
    /^\/api\/mcp\/[^/]+$/.test(pathname) ||
    // OAuth-oppdagelse (MCP-klienter som claude.ai spør her før de kobler til). Må gi et ærlig 404, ikke
    // en omdirigering til innloggingssiden, ellers tror klienten at connectoren krever OAuth-innlogging.
    pathname.startsWith("/.well-known/oauth-")
  );
}
