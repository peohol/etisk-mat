import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hashSecret, type AuthorizationRequest, type OAuthGrantStore } from "@/lib/oauth/server";
import { newUserAgentSecret, userOAuth } from "@/lib/user-agent/oauth";
import { maySeeClosedSite } from "./admin-allowlist";

/**
 * Tilkoblingene til brukernes egne KI-agenter (#838). Alt som gjelder én bruker, tar imot bruker-id-en fra en
 * innlogget økt eller fra tokenet, aldri fra klienten. Bare hashene lagres; engangsbruk, utløp og gjenbruk
 * håndheves i databasefunksjonene.
 */

const CODE_SECONDS = 5 * 60;
const CONNECTIONS = "user_agent_connections";

async function call<T>(
  client: SupabaseClient,
  name: string,
  args: Record<string, string> = {},
): Promise<T> {
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(`${name} feilet: ${error.message}`);
  return data as T;
}

export function createUserGrantStore(client: SupabaseClient): OAuthGrantStore {
  return {
    exchangeCode: ({ code, clientId, redirectUri, codeChallenge, issued }) =>
      call<boolean>(client, "user_agent_exchange", {
        p_code_hash: hashSecret(code),
        p_client_id: clientId,
        p_redirect_uri: redirectUri,
        p_code_challenge: codeChallenge,
        p_access_hash: hashSecret(issued.accessToken),
        p_refresh_hash: hashSecret(issued.refreshToken),
      }),
    refresh: ({ refreshToken, clientId, issued }) =>
      call<boolean>(client, "user_agent_refresh", {
        p_refresh_hash: hashSecret(refreshToken),
        p_client_id: clientId,
        p_access_hash: hashSecret(issued.accessToken),
        p_new_refresh_hash: hashSecret(issued.refreshToken),
      }),
  };
}

/** Er piloten slått på? Bryteren ligger i databasen (`user_agent_access`). */
export const isUserAgentAccessEnabled = (client: SupabaseClient): Promise<boolean> =>
  call<boolean>(client, "user_agent_enabled");

/** Engangskoden KI-tjenesten veksler inn etter at brukeren har godkjent. */
export async function createUserAuthorizationCode(
  client: SupabaseClient,
  userId: string,
  request: AuthorizationRequest,
  { calendarAccess }: { calendarAccess: boolean },
): Promise<string> {
  const code = newUserAgentSecret();
  const { error } = await client.from("user_agent_tokens").insert({
    token_hash: hashSecret(code),
    kind: "code",
    user_id: userId,
    client_id: request.clientId,
    client_name: request.clientName,
    scope: userOAuth.config.scope,
    redirect_uri: request.redirectUri,
    code_challenge: request.codeChallenge,
    expires_at: new Date(Date.now() + CODE_SECONDS * 1000).toISOString(),
    // Bare når brukeren sier ja, så tilkobling også virker før kolonnen er på plass.
    ...(calendarAccess ? { calendar_access: true } : {}),
  });
  if (error) throw new Error(`Lagring av engangskoden feilet: ${error.message}`);
  return code;
}

export type UserAgentAccess =
  { kind: "ok"; userId: string; connectionId: string } | { kind: "denied" } | { kind: "limited" };

/**
 * Hvem tokenet hører til. Kontoen slås opp hver gang, så en slettet konto, eller en som ikke lenger har tilgang til
 * nettstedet, mister tilgangen med en gang. Feiler oppslaget, kastes det; tilgang gis aldri på et usikkert grunnlag.
 */
export async function authenticateUserAgent(
  client: SupabaseClient,
  token: string | null,
): Promise<UserAgentAccess> {
  if (token === null) return { kind: "denied" };
  const rows = await call<
    { connection_id: string; user_id: string; scope: string; limited: boolean }[]
  >(client, "user_agent_authenticate", { p_token_hash: hashSecret(token) });
  const connection = rows[0];
  if (connection === undefined || connection.scope !== userOAuth.config.scope) {
    return { kind: "denied" };
  }
  if (connection.limited) return { kind: "limited" };
  const { data, error } = await client.auth.admin.getUserById(connection.user_id);
  if (error && error.status !== 404) throw new Error(`Oppslag av kontoen feilet: ${error.name}`);
  return data.user && maySeeClosedSite(data.user.email)
    ? { kind: "ok", userId: data.user.id, connectionId: connection.connection_id }
    : { kind: "denied" };
}

export interface UserAgentConnection {
  id: string;
  name: string;
  connectedAt: string;
  lastUsedAt: string | null;
  /** Brukeren har gitt den lov til å se og endre kalenderen. */
  calendarAccess: boolean;
}

export async function loadUserAgentConnections(
  client: SupabaseClient,
  userId: string,
): Promise<UserAgentConnection[]> {
  const { data, error } = await client
    .from(CONNECTIONS)
    .select("*")
    .eq("user_id", userId)
    .is("revoked_at", null)
    .order("created_at")
    .returns<
      {
        id: string;
        client_name: string;
        created_at: string;
        last_used_at: string | null;
        calendar_access?: boolean;
      }[]
    >();
  if (error) throw new Error(`Oppslag av tilkoblingene feilet: ${error.message}`);
  return data.map((row) => ({
    id: row.id,
    name: row.client_name,
    connectedAt: row.created_at,
    lastUsedAt: row.last_used_at,
    calendarAccess: row.calendar_access === true,
  }));
}

/** Kobler fra. Virker straks, og bare for brukerens egne tilkoblinger. */
export async function revokeUserAgentConnection(
  client: SupabaseClient,
  userId: string,
  connectionId: string,
): Promise<void> {
  const { error } = await client
    .from(CONNECTIONS)
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", connectionId)
    .eq("user_id", userId)
    .is("revoked_at", null);
  if (error) throw new Error(`Frakobling feilet: ${error.message}`);
}

/** Gir en av brukerens egne tilkoblinger lov til å se og endre kalenderen, eller tar det tilbake. Virker straks. */
export async function setUserAgentCalendarAccess(
  client: SupabaseClient,
  userId: string,
  connectionId: string,
  allowed: boolean,
): Promise<void> {
  const { error } = await client
    .from(CONNECTIONS)
    .update({ calendar_access: allowed })
    .eq("id", connectionId)
    .eq("user_id", userId)
    .is("revoked_at", null);
  if (error) throw new Error(`Lagring av tillatelsen feilet: ${error.message}`);
}
