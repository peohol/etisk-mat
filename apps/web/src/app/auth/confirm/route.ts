import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseAuthClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth/safe-next";

/**
 * Innlogging med token_hash (`/auth/confirm?token_hash=…&type=email`). E-postene fra Supabase har bare en kode,
 * ikke en lenke: e-postfiltre åpner lenker på forhånd og ville brukt opp koden. Ruten brukes av e2e-testene, som
 * lager et token med service-nøkkelen i stedet for å sende e-post.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  // Kun interne stier som redirect-mål (hindrer åpen redirect).
  const next = safeNextPath(searchParams.get("next"));

  if (tokenHash && type) {
    const client = await createSupabaseAuthClient();
    if (client) {
      const { error } = await client.auth.verifyOtp({ type, token_hash: tokenHash });
      // Relativ adresse: bak en proxy er ikke verten i `request.url` nødvendigvis den brukeren er på.
      if (!error) redirect(next);
    }
  }
  redirect("/konto?feil=bekreftelse");
}
