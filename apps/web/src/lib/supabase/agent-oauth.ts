import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateAgentKey, hashAgentKey } from "@etisk-mat/agent-api";
import { CONNECTION_LABEL } from "@/lib/agent-api/oauth";
import type { AuthorizationRequest, OAuthGrantStore } from "@/lib/oauth/server";

/**
 * Lagringen bak innloggingen for ChatGPT (#812): `agent_oauth_tokens` og tilkoblingene i `agent_keys`. Bare
 * hashene lagres. Engangsbruk, utløp og gjenbruk håndheves i databasefunksjonene.
 */

const CODE_SECONDS = 5 * 60;

async function granted(
  client: SupabaseClient,
  name: string,
  args: Record<string, string>,
): Promise<boolean> {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(`${name} feilet: ${error.message}`);
  return data === true;
}

export function createOAuthGrantStore(client: SupabaseClient): OAuthGrantStore {
  return {
    exchangeCode: ({ code, clientId, redirectUri, codeChallenge, issued }) =>
      granted(client, "agent_oauth_exchange", {
        p_code_hash: hashAgentKey(code),
        p_client_id: clientId,
        p_redirect_uri: redirectUri,
        p_code_challenge: codeChallenge,
        p_label: CONNECTION_LABEL,
        p_access_hash: hashAgentKey(issued.accessToken),
        p_refresh_hash: hashAgentKey(issued.refreshToken),
      }),
    refresh: ({ refreshToken, clientId, issued }) =>
      granted(client, "agent_oauth_refresh", {
        p_refresh_hash: hashAgentKey(refreshToken),
        p_client_id: clientId,
        p_access_hash: hashAgentKey(issued.accessToken),
        p_new_refresh_hash: hashAgentKey(issued.refreshToken),
      }),
  };
}

/** Engangskoden klienten veksler inn etter at administratoren har godkjent tilkoblingen. */
export async function createAuthorizationCode(
  client: SupabaseClient,
  request: AuthorizationRequest,
): Promise<string> {
  const code = generateAgentKey();
  const { error } = await client.from("agent_oauth_tokens").insert({
    token_hash: hashAgentKey(code),
    kind: "code",
    client_id: request.clientId,
    redirect_uri: request.redirectUri,
    code_challenge: request.codeChallenge,
    expires_at: new Date(Date.now() + CODE_SECONDS * 1000).toISOString(),
  });
  if (error) throw new Error(`Lagring av engangskoden feilet: ${error.message}`);
  return code;
}

export interface ChatGptConnection {
  id: string;
  connectedAt: string;
}

/** Den aktive tilkoblingen, eller null når ChatGPT ikke er koblet til. */
export async function loadChatGptConnection(
  client: SupabaseClient,
): Promise<ChatGptConnection | null> {
  const { data, error } = await client
    .from("agent_keys")
    .select("id,created_at")
    .not("oauth_client_id", "is", null)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Oppslag av tilkoblingen feilet: ${error.message}`);
  return data ? { id: data.id as string, connectedAt: data.created_at as string } : null;
}

export async function revokeChatGptConnections(client: SupabaseClient): Promise<void> {
  const { error } = await client
    .from("agent_keys")
    .update({ revoked_at: new Date().toISOString() })
    .not("oauth_client_id", "is", null)
    .is("revoked_at", null);
  if (error) throw new Error(`Frakobling feilet: ${error.message}`);
}
