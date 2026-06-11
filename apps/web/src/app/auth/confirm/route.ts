import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseAuthClient } from "@/lib/supabase/server";

/**
 * E-postbekreftelse via token_hash (anbefalt server-side OTP-flyt for @supabase/ssr). Brukes når
 * e-postmalen peker på `{SITE_URL}/auth/confirm?token_hash={{ .TokenHash }}&type=email`.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next") ?? "/konto";

  if (tokenHash && type) {
    const client = await createSupabaseAuthClient();
    if (client) {
      const { error } = await client.auth.verifyOtp({ type, token_hash: tokenHash });
      if (!error) return NextResponse.redirect(`${origin}${next}`);
    }
  }
  return NextResponse.redirect(`${origin}/konto?feil=bekreftelse`);
}
