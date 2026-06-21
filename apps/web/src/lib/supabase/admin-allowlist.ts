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
