// Admin-autorisasjon for /admin-flaten og admin Server Actions.
//
// Modell (allowlist): en bruker er admin hvis den er innlogget OG e-posten står i `ADMIN_EMAILS`
// (komma-/mellomrom-separert env-variabel). Tom/usatt liste = ingen admins.
//
// Miljølogikk: lokalt/CI uten Supabase er admin-flaten åpen for utvikling – da er ingenting
// sensitivt tilkoblet (lager-klientene er `null`, og skrivinger blir no-ops). Så snart en
// Supabase-URL er satt (et faktisk miljø der service_role kan skrive), KREVES ekte admin. Dette
// feiler trygt: om kun service-nøkkelen er satt uten innlogging, slipper ingen gjennom.
//
// Den rene allowlist-logikken bor i `admin-allowlist.ts` (uten next/*-import) så den kan deles med
// Edge-middleware. Denne modulen legger på server-only-bitene (cookie-økt + redirect).

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { READER_VIEW_COOKIE } from "@/app/skarverksted/frame-boot";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import {
  adminEmailAllowlist,
  isAdminEmail,
  isSupabaseDeployment,
} from "@/lib/supabase/admin-allowlist";

export { adminEmailAllowlist };

async function isAdminRequest(): Promise<boolean> {
  if (!isSupabaseDeployment()) return true;
  const user = await getAuthenticatedUser();
  return isAdminEmail(user?.email);
}

/** Er den nåværende forespørselen fra en autorisert admin? Kaster aldri. */
export async function isCurrentUserAdmin(): Promise<boolean> {
  if (!isSupabaseDeployment()) return true;
  // Skårverkstedet viser sidene slik leserne ser dem. Dette kan bare ta bort tilgang, aldri gi den, og
  // vaktene under ser bort fra det, så admin-sider i andre faner virker som før.
  if (process.env.VERCEL_ENV !== "production" && (await cookies()).has(READER_VIEW_COOKIE)) {
    return false;
  }
  return isAdminRequest();
}

/** Side-/layout-vakt: send ikke-admin til innlogging. Bruk øverst i admin-layouten. */
export async function requireAdminPage(): Promise<void> {
  if (await isAdminRequest()) return;
  redirect("/konto?neste=/admin");
}

/**
 * Handling-vakt: kast for ikke-admin. Bruk som FØRSTE linje i hver admin Server Action.
 * Server Actions er selvstendige POST-endepunkter, så de må sjekkes uavhengig av side-vakten.
 */
export async function assertAdminAction(): Promise<void> {
  if (await isAdminRequest()) return;
  throw new Error("Ikke autorisert: handlingen krever admin-tilgang.");
}
