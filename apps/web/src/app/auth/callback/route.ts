import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAuthClient } from "@/lib/supabase/server";

/**
 * OAuth/PKCE-callback: veksler en `code` fra Supabase (f.eks. fra e-postbekreftelse) inn til en
 * innlogget økt, og redirecter til `next` (default /konto). @supabase/ssr setter øktcookiene.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/konto";

  if (code) {
    const client = await createSupabaseAuthClient();
    if (client) {
      const { error } = await client.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(`${origin}${next}`);
    }
  }
  return NextResponse.redirect(`${origin}/konto?feil=bekreftelse`);
}
