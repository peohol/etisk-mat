/**
 * Felles miljølogikk for e2e-testbatteriet: er siden stengt (ADR 0166), og hvordan skaffer testene
 * seg en admin-økt for å se innholdet?
 *
 * Siden er stengt for alle unntatt innloggede admins NÅR Supabase er konfigurert (samme vilkår som
 * middleware). Da kan innholdstestene bare kjøre som innlogget admin. Admin-økten skaffes slik:
 *   1. E2E_ADMIN_EMAIL/E2E_ADMIN_PASSWORD satt → bruk den eksisterende testbrukeren.
 *   2. Ellers, med SUPABASE_SERVICE_ROLE_KEY → en KORTLIVET testadmin per kjøring: opprettes med
 *      tilfeldig passord før testene og slettes etterpå. Den er admin KUN i appen som testene selv
 *      starter (e-posten legges til ADMIN_EMAILS for den prosessen), aldri i den deployerte siden.
 *   3. Ingen av delene → oppsettet feiler med en tydelig melding (aldri falskt grønt).
 */
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const env = process.env;

/** Supabase-URL og anon-nøkkel, med samme fallback som middleware/server-klienten. */
export const supabaseUrl = env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = env.SUPABASE_ANON_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Speiler middleware: siden er stengt for ikke-admins når Supabase er konfigurert (ADR 0166). */
export const siteIsClosed = Boolean(supabaseUrl && supabaseAnonKey);

/** Lagret nettleserøkt for admin (cookies), skrevet av oppsettet og brukt av innholdstestene. */
export const ADMIN_STATE_PATH = fileURLToPath(new URL("../.auth/admin.json", import.meta.url));

/** Domene for kortlivede testadmins – `.invalid` kan aldri motta e-post (RFC 2606). */
const EPHEMERAL_DOMAIN = "etisk-mat-e2e.invalid";
const EPHEMERAL_PATTERN = /^e2e-admin-[a-z0-9-]+@etisk-mat-e2e\.invalid$/;

/** Er e-posten en kortlivet testadmin fra denne mekanismen? (brukes i opprydding av rester) */
export function isEphemeralAdminEmail(email: string | undefined): boolean {
  return email !== undefined && EPHEMERAL_PATTERN.test(email);
}

export type AdminSessionMode =
  | { kind: "not-needed" }
  | { kind: "existing"; email: string; password: string }
  | { kind: "ephemeral"; email: string; serviceRoleKey: string; url: string }
  | { kind: "unavailable"; reason: string };

/**
 * Hvordan admin-økten skaffes i dette miljøet. E-posten til den kortlivede admin-en legges i env
 * første gang (hovedprosessen leser konfigurasjonen før arbeiderne startes og arver den), så
 * oppsett, tester, opprydding og appserveren alle ser SAMME e-post i én kjøring.
 */
export function adminSessionMode(): AdminSessionMode {
  if (!siteIsClosed) return { kind: "not-needed" };
  if (env.E2E_ADMIN_EMAIL && env.E2E_ADMIN_PASSWORD) {
    return { kind: "existing", email: env.E2E_ADMIN_EMAIL, password: env.E2E_ADMIN_PASSWORD };
  }
  // Kortlivet admin forutsetter at testene starter appen selv (ellers blir den ikke admin der).
  if (env.SUPABASE_SERVICE_ROLE_KEY && supabaseUrl && !env.E2E_BASE_URL) {
    env.E2E_EPHEMERAL_ADMIN_EMAIL ??= `e2e-admin-${randomUUID()}@${EPHEMERAL_DOMAIN}`;
    return {
      kind: "ephemeral",
      email: env.E2E_EPHEMERAL_ADMIN_EMAIL,
      serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
      url: supabaseUrl,
    };
  }
  return {
    kind: "unavailable",
    reason:
      "Siden er stengt for ikke-admins (ADR 0166), men verken E2E_ADMIN_EMAIL/E2E_ADMIN_PASSWORD " +
      "eller SUPABASE_SERVICE_ROLE_KEY (uten E2E_BASE_URL) er satt – innholdstestene kan ikke " +
      "logge inn.",
  };
}

/** ADMIN_EMAILS for appserveren testene starter: eksisterende liste + testadmin-e-posten. */
export function adminEmailsForTestServer(mode: AdminSessionMode): string {
  const extra = mode.kind === "existing" || mode.kind === "ephemeral" ? mode.email : undefined;
  return [env.ADMIN_EMAILS, extra].filter((part) => part && part.length > 0).join(",");
}
