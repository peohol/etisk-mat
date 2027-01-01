"use server";

import type { ConsentAnswer } from "@/lib/oauth/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { maySeeClosedSite } from "@/lib/supabase/admin-allowlist";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { createUserAuthorizationCode } from "@/lib/supabase/user-agent";
import { userOAuth } from "@/lib/user-agent/oauth";

/**
 * Brukerens svar på samtykket. Både innloggingen og forespørselen sjekkes på nytt her, så reglene gjelder uansett
 * hva som ble sendt inn. Koden knyttes til den innloggede brukeren.
 */
export async function answerUserConnection(
  query: string,
  approved: boolean,
  calendarAccess: boolean,
): Promise<ConsentAnswer> {
  const user = await getAuthenticatedUser();
  if (!user) return { error: "Du er logget ut. Last siden på nytt og logg inn." };
  const outcome = userOAuth.parseAuthorizationRequest(new URLSearchParams(query));
  if (outcome.kind === "redirect") return { url: outcome.url };
  if (outcome.kind === "unknown_client") {
    return { error: "Start tilkoblingen på nytt fra KI-tjenesten din." };
  }
  if (!approved) return { url: userOAuth.deniedRedirect(outcome.request) };
  if (!maySeeClosedSite(user.email)) return { error: "Etisk mat er ikke åpnet for alle ennå." };
  const client = createSupabaseAdminClient();
  if (!client) return { error: "Etisk mat svarer ikke akkurat nå. Prøv igjen senere." };
  try {
    const code = await createUserAuthorizationCode(client, user.id, outcome.request, {
      calendarAccess: calendarAccess === true,
    });
    return { url: userOAuth.approvedRedirect(outcome.request, code) };
  } catch (cause) {
    console.error("Tilkoblingen av en KI-agent kunne ikke lagres.", cause);
    return { error: "Klarte ikke å lagre tilkoblingen. Prøv igjen." };
  }
}
