"use server";

import { revalidatePath } from "next/cache";
import type { AuthResult } from "@/lib/auth/auth-result";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { revokeUserAgentConnection } from "@/lib/supabase/user-agent";

/** Kobler fra en av brukerens egne KI-assistenter. */
export async function disconnectAgent(connectionId: string): Promise<AuthResult> {
  const user = await getAuthenticatedUser();
  const client = createSupabaseAdminClient();
  if (!user || !client) return { error: "Du er logget ut. Last siden på nytt." };
  try {
    await revokeUserAgentConnection(client, user.id, connectionId);
  } catch (cause) {
    console.error("En KI-agent kunne ikke kobles fra.", cause);
    return { error: "Klarte ikke å koble fra. Prøv igjen." };
  }
  revalidatePath("/konto");
  return {};
}
