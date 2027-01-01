import { NextResponse } from "next/server";
import { todayInNorway } from "@/lib/meal-calendar/dates";
import { loadMyData } from "@/lib/supabase/my-data";
import { createSupabaseAuthClient, getAuthenticatedUser } from "@/lib/supabase/server";

/**
 * Alt den innloggede har lagret, som en fil. Leses med brukerens egen tilgang, så databasen stopper andres rader.
 * Ligger under `/konto`, som er åpen for alle med konto også mens nettstedet er stengt.
 */
export const dynamic = "force-dynamic";

const PRIVATE = { "Cache-Control": "private, no-store" };
const refuse = (status: number, message: string) =>
  new NextResponse(message, {
    status,
    headers: { ...PRIVATE, "Content-Type": "text/plain; charset=utf-8" },
  });

export async function GET() {
  const user = await getAuthenticatedUser();
  const client = user && (await createSupabaseAuthClient());
  if (!client) return refuse(401, "Logg inn på kontoen din og prøv igjen.");
  try {
    const today = todayInNorway();
    const data = {
      "Hentet ut": today,
      "E-post": user.email,
      ...(await loadMyData(client, user.id)),
    };
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        ...PRIVATE,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="etisk-mat-${today}.json"`,
      },
    });
  } catch (error) {
    console.error("Brukerens data kunne ikke hentes:", error);
    return refuse(500, "Vi klarte ikke å hente alt. Gå tilbake og prøv igjen.");
  }
}
