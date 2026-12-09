import { NextResponse } from "next/server";
import { isCurrentUserAdmin } from "@/lib/supabase/admin-auth";
import { loadAdminTaskCounts } from "@/data/admin-tasks";
import { EMPTY_ADMIN_TASK_COUNTS } from "@/components/app-nav";

/**
 * Antall ventende admin-oppgaver (ADR 0152) – for tallindikatorene i admin-menyen og «Admin»-punktet
 * i hovedmenyen. Kun for innloggede admins; alle andre får 403 uten innhold (ingen lekkasje av
 * kø-tilstand). Hentes klient-side så de offentlige sidene forblir statiske.
 */
export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  if (!(await isCurrentUserAdmin())) {
    return NextResponse.json(
      { isAdmin: false },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    const counts = await loadAdminTaskCounts();
    return NextResponse.json(
      { isAdmin: true, counts },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    // Tellinger er pynt – feiler de, viser menyen seg bare uten tall.
    return NextResponse.json(
      { isAdmin: true, counts: EMPTY_ADMIN_TASK_COUNTS },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
