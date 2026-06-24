import { NextResponse } from "next/server";
import { isCurrentUserAdmin } from "@/lib/supabase/admin-auth";

/**
 * Om den innloggede brukeren er admin. AppShell henter dette klient-side for å avgjøre om «Admin»
 * (tannhjul) skal vises under «Mine sider». Auth-sjekken holdes dermed UTENFOR sidegjengivelsen, så
 * de offentlige sidene (/about, /kilder, /metode m.fl.) forblir statiske/prerendret i stedet for å
 * bli request-time-dynamiske bare for å avgjøre et valgfritt menypunkt.
 *
 * Selve /admin er gjerdet inn server-side uansett (middleware + layout-vakt + action-vakt), så denne
 * boolske verdien er ren navigasjonsbekvemmelighet. Leser auth-cookien per forespørsel → aldri cachet.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const isAdmin = await isCurrentUserAdmin();
  return NextResponse.json({ isAdmin }, { headers: { "Cache-Control": "no-store" } });
}
