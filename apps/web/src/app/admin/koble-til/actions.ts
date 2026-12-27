"use server";

import { imageOAuth } from "@/lib/agent-api/oauth";
import type { ConsentAnswer } from "@/lib/oauth/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { createAuthorizationCode } from "@/lib/supabase/agent-oauth";

/**
 * Svaret på samtykket: adressen nettleseren skal sendes tilbake til. Forespørselen tolkes på nytt her, så
 * reglene for klient og tilbakeadresse gjelder uansett hva som ble sendt inn. Klienten navigerer selv,
 * fordi nettsidens innholdsregler (form-action) ikke lar et skjema føre til et annet nettsted.
 */
export async function answerConnection(query: string, approved: boolean): Promise<ConsentAnswer> {
  await assertAdminAction();
  const outcome = imageOAuth.parseAuthorizationRequest(new URLSearchParams(query));
  if (outcome.kind === "redirect") return { url: outcome.url };
  if (outcome.kind === "unknown_client") {
    return { error: "Forespørselen kom ikke fra ChatGPT. Start tilkoblingen på nytt derfra." };
  }
  if (!approved) return { url: imageOAuth.deniedRedirect(outcome.request) };
  const client = createSupabaseAdminClient();
  if (!client) return { error: "Databasen er ikke tilgjengelig akkurat nå. Prøv igjen senere." };
  try {
    return {
      url: imageOAuth.approvedRedirect(
        outcome.request,
        await createAuthorizationCode(client, outcome.request),
      ),
    };
  } catch {
    return { error: "Klarte ikke å lagre tilkoblingen. Prøv igjen." };
  }
}
