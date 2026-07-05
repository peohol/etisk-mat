import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseAuthClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth/safe-next";

/**
 * E-postbekreftelse via token_hash (anbefalt server-side OTP-flyt for @supabase/ssr). Brukes når
 * e-postmalen peker på `{SITE_URL}/auth/confirm?token_hash={{ .TokenHash }}&type=email`.
 *
 * Token_hash er IKKE bundet til nettleseren som startet flyten (i motsetning til PKCE-kodeflyten i
 * /auth/callback), så lenken virker også når e-posten åpnes på en annen enhet. «Glemt passord»-
 * malen bør derfor peke hit: `…/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/auth/reset`.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  // Kun interne stier som redirect-mål (hindrer åpen redirect); samme sanering som /auth/callback.
  const next = safeNextPath(searchParams.get("next"));

  if (tokenHash && type) {
    const client = await createSupabaseAuthClient();
    if (client) {
      const { error } = await client.auth.verifyOtp({ type, token_hash: tokenHash });
      if (!error) return NextResponse.redirect(`${origin}${next}`);
    }
  }
  // Recovery-flyten har sin egen, veiledende feilside («lenken er ugyldig/utløpt» + be om ny).
  if (next === "/auth/reset") return NextResponse.redirect(`${origin}/auth/reset`);
  return NextResponse.redirect(`${origin}/konto?feil=bekreftelse`);
}
