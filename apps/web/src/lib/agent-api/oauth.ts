import { createHash } from "node:crypto";
import { resolveSiteUrl } from "@/lib/site-url";

/**
 * Innlogging for ChatGPT (#812): OAuth 2.1 med PKCE, så brukeren logger inn i stedet for å lime inn en nøkkel.
 * Etisk mat er sin egen autorisasjonsserver. Samtykket gis av en innlogget administrator på
 * `/admin/koble-til`, og en tilkobling blir en vanlig rad i `agent_keys` med rollen `bilder`.
 *
 * Utstederen har en egen sti (`/api/oauth`), så oppdagelsen bare gjelder `/api/mcp`. Connectorene med nøkkel i
 * adressen (`/api/mcp/<nøkkel>`) finner ingen metadata og blir ikke bedt om å logge inn.
 *
 * Ren logikk uten database, så reglene kan testes for seg.
 */

export const MCP_PATH = "/api/mcp";
const ISSUER_PATH = "/api/oauth";
export const CONSENT_PATH = "/admin/koble-til";
export const OAUTH_SCOPE = "bilder";
export const CONNECTION_LABEL = "ChatGPT – bilder";

const issuerUrl = () => `${resolveSiteUrl()}${ISSUER_PATH}`;
const resourceUrl = () => `${resolveSiteUrl()}${MCP_PATH}`;
export const resourceMetadataUrl = () =>
  `${resolveSiteUrl()}/.well-known/oauth-protected-resource${MCP_PATH}`;

/** RFC 9728. */
export function protectedResourceMetadata() {
  return {
    resource: resourceUrl(),
    authorization_servers: [issuerUrl()],
    bearer_methods_supported: ["header"],
    scopes_supported: [OAUTH_SCOPE],
    resource_name: "Etisk mat",
  };
}

/** RFC 8414. */
export function authorizationServerMetadata() {
  return {
    issuer: issuerUrl(),
    authorization_endpoint: `${resolveSiteUrl()}${CONSENT_PATH}`,
    token_endpoint: `${issuerUrl()}/token`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    // Et fornyelsestoken utstedes alltid; offline_access godtas fordi noen klienter ber om det.
    scopes_supported: [OAUTH_SCOPE, "offline_access"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  };
}

/**
 * Bare ChatGPT kan kobles til. Klient-id-en er en adresse på chatgpt.com (Client ID Metadata Document), og koden
 * sendes bare til ChatGPTs egne tilbakeadresser. Siden begge er låst til OpenAIs domene, trenger vi ikke hente
 * dokumentet, og serveren gjør ingen oppslag styrt av den som spør.
 */
const CLIENT_ORIGIN = "https://chatgpt.com";
const REDIRECT_URI =
  /^https:\/\/chatgpt\.com\/(?:connector_platform_oauth_redirect|connector\/oauth\/[A-Za-z0-9_-]{1,200})$/;

function isKnownClient(clientId: string): boolean {
  if (clientId.length > 500 || !URL.canParse(clientId)) return false;
  const url = new URL(clientId);
  return url.origin === CLIENT_ORIGIN && url.username === "" && url.password === "";
}

export interface AuthorizationRequest {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
}

export type AuthorizationOutcome =
  | { kind: "ok"; request: AuthorizationRequest }
  /** Feil som klienten skal få vite om. */
  | { kind: "redirect"; url: string }
  /** Ukjent klient eller tilbakeadresse: nettleseren skal ikke sendes noe sted. */
  | { kind: "unknown_client" };

/** Tilbakeadressen med svaret. `iss` er alltid med (RFC 9207), som ChatGPT krever. */
function redirectBack(
  request: Pick<AuthorizationRequest, "redirectUri" | "state">,
  params: Record<string, string>,
): string {
  const url = new URL(request.redirectUri);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  if (request.state !== null) url.searchParams.set("state", request.state);
  url.searchParams.set("iss", issuerUrl());
  return url.toString();
}

export const approvedRedirect = (request: AuthorizationRequest, code: string) =>
  redirectBack(request, { code });

export const deniedRedirect = (request: AuthorizationRequest) =>
  redirectBack(request, {
    error: "access_denied",
    error_description: "Tilkoblingen ble avbrutt.",
  });

const isOwnResource = (resource: string | null) =>
  resource === null || resource.replace(/\/$/, "") === resourceUrl();

export function parseAuthorizationRequest(query: URLSearchParams): AuthorizationOutcome {
  const clientId = query.get("client_id") ?? "";
  const redirectUri = query.get("redirect_uri") ?? "";
  if (!isKnownClient(clientId) || !REDIRECT_URI.test(redirectUri)) {
    return { kind: "unknown_client" };
  }
  const state = query.get("state");
  const codeChallenge = query.get("code_challenge") ?? "";
  const fail = (error: string, error_description: string): AuthorizationOutcome => ({
    kind: "redirect",
    url: redirectBack(
      { redirectUri, state: state?.slice(0, 2000) ?? null },
      { error, error_description },
    ),
  });
  if (state !== null && state.length > 2000) return fail("invalid_request", "state er for lang");
  if (query.get("response_type") !== "code") {
    return fail("unsupported_response_type", "response_type=code kreves");
  }
  if (query.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) {
    return fail("invalid_request", "PKCE med S256 kreves");
  }
  if (!isOwnResource(query.get("resource"))) {
    return fail("invalid_target", `resource må være ${resourceUrl()}`);
  }
  return { kind: "ok", request: { clientId, redirectUri, codeChallenge, state } };
}

/** Et nytt par tokener i klartekst. Bare hashene lagres. */
export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface OAuthGrantStore {
  exchangeCode(input: {
    code: string;
    clientId: string;
    redirectUri: string;
    codeChallenge: string;
    issued: TokenPair;
  }): Promise<boolean>;
  refresh(input: { refreshToken: string; clientId: string; issued: TokenPair }): Promise<boolean>;
}

export interface TokenReply {
  status: 200 | 400 | 401;
  body: Record<string, string | number>;
}

/** Levetiden er den samme som i `agent_oauth_issue` i databasen. */
const ACCESS_TOKEN_SECONDS = 3600;

const tokenError = (error: string, error_description: string, status: 400 | 401 = 400) => ({
  status,
  body: { error, error_description },
});

/** Token-endepunktet: veksler inn en kode, eller fornyer en tilkobling. */
export async function handleTokenRequest(
  form: URLSearchParams,
  store: OAuthGrantStore,
  generateSecret: () => string,
): Promise<TokenReply> {
  const field = (name: string) => form.get(name) ?? "";
  if (form.has("client_assertion") || form.has("client_secret")) {
    return tokenError(
      "invalid_client",
      "Klienten skal ikke autentisere seg, bare bruke PKCE.",
      401,
    );
  }
  if (!isOwnResource(form.get("resource"))) {
    return tokenError("invalid_target", `resource må være ${resourceUrl()}`);
  }
  const issued: TokenPair = { accessToken: generateSecret(), refreshToken: generateSecret() };
  const clientId = field("client_id");
  let granted: boolean;
  switch (form.get("grant_type")) {
    case "authorization_code": {
      const verifier = field("code_verifier");
      if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) {
        return tokenError("invalid_grant", "code_verifier mangler eller er ugyldig");
      }
      granted = await store.exchangeCode({
        code: field("code"),
        clientId,
        redirectUri: field("redirect_uri"),
        codeChallenge: createHash("sha256").update(verifier).digest("base64url"),
        issued,
      });
      break;
    }
    case "refresh_token":
      granted = await store.refresh({ refreshToken: field("refresh_token"), clientId, issued });
      break;
    default:
      return tokenError("unsupported_grant_type", "Støttet: authorization_code, refresh_token");
  }
  if (!granted) return tokenError("invalid_grant", "Koden eller tokenet er ugyldig eller utløpt.");
  return {
    status: 200,
    body: {
      access_token: issued.accessToken,
      token_type: "Bearer",
      expires_in: ACCESS_TOKEN_SECONDS,
      refresh_token: issued.refreshToken,
      scope: OAUTH_SCOPE,
    },
  };
}
