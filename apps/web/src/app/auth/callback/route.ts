import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAuthClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth/safe-next";

/**
 * OAuth/PKCE-callback: veksler en `code` fra Supabase (f.eks. fra e-postbekreftelse) inn til en
 * innlogget økt, og redirecter til `next` (default /konto). @supabase/ssr setter øktcookiene.
 *
 * NB: kodeflyt forutsetter SAMME nettleser som startet flyten (PKCE-verifieren ligger i cookie).
 * E-postlenker som kan åpnes på en annen enhet bør derfor bruke token_hash-flyten via
 * /auth/confirm (verifyOtp) i stedet – se e-postmal-oppsettet i README/PR.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  // Kun interne stier som redirect-mål (hindrer åpen redirect); se safeNextPath.
  const next = safeNextPath(searchParams.get("next"));

  if (code) {
    const client = await createSupabaseAuthClient();
    if (client) {
      const { error } = await client.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(`${origin}${next}`);
    }
  }
  // Recovery-flyten har sin egen, veiledende feilside («lenken er ugyldig/utløpt» + be om ny).
  if (next === "/auth/reset") return NextResponse.redirect(`${origin}/auth/reset`);
  return NextResponse.redirect(`${origin}/konto?feil=bekreftelse`);
}
