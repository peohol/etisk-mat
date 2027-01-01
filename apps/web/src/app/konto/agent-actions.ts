"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthResult } from "@/lib/auth/auth-result";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { revokeUserAgentConnection, setUserAgentCalendarAccess } from "@/lib/supabase/user-agent";

/** Felles for endringene: brukeren kommer fra økten, og `change` gjelder bare hens egne tilkoblinger. */
async function changeConnection(
  change: (client: SupabaseClient, userId: string) => Promise<void>,
  failed: string,
): Promise<AuthResult> {
  const user = await getAuthenticatedUser();
  const client = createSupabaseAdminClient();
  if (!user || !client) return { error: "Du er logget ut. Last siden på nytt." };
  try {
    await change(client, user.id);
  } catch (cause) {
    console.error(failed, cause);
    return { error: failed };
  }
  revalidatePath("/konto");
  return {};
}

/** Kobler fra en av brukerens egne KI-assistenter. */
export async function disconnectAgent(connectionId: string): Promise<AuthResult> {
  return changeConnection(
    (client, userId) => revokeUserAgentConnection(client, userId, connectionId),
    "Klarte ikke å koble fra. Prøv igjen.",
  );
}

/** Lar en av brukerens egne KI-assistenter se og endre kalenderen, eller tar det tilbake. */
export async function setAgentCalendarAccess(
  connectionId: string,
  allowed: boolean,
): Promise<AuthResult> {
  if (typeof allowed !== "boolean") return { error: "Noe stemte ikke. Last siden på nytt." };
  return changeConnection(
    (client, userId) => setUserAgentCalendarAccess(client, userId, connectionId, allowed),
    "Valget ble ikke lagret. Prøv igjen.",
  );
}
