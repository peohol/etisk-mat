import { createHash, randomBytes } from "node:crypto";
import { resolveSiteUrl } from "@/lib/site-url";

/**
 * Innlogging for KI-agenter: OAuth 2.1 med PKCE, der Etisk mat er sin egen autorisasjonsserver. Brukes av to
 * adskilte innganger, hver med egen adresse, utsteder, samtykkeside og egne tabeller:
 *
 * - bildene fra ChatGPT (`lib/agent-api/oauth.ts`, #812), for administratoren
 * - brukerens egen KI-agent (`lib/user-agent/oauth.ts`, #838), for hver enkelt bruker
 *
 * Ren logikk uten database, så reglene kan testes for seg.
 */

/** En KI-tjeneste som kan kobles til. */
export interface OAuthClient {
  name: string;
  /**
   * Klient-id-en er en adresse på dette domenet (Client ID Metadata Document), og koden sendes bare til
   * `redirectUri`. Siden begge er låst til leverandørens domene, trenger vi ikke hente dokumentet, og serveren
   * gjør ingen oppslag styrt av den som spør.
   */
  origin: string;
  redirectUri: RegExp;
}

export const CHATGPT: OAuthClient = {
  name: "ChatGPT",
  origin: "https://chatgpt.com",
  redirectUri:
    /^https:\/\/chatgpt\.com\/(?:connector_platform_oauth_redirect|connector\/oauth\/[A-Za-z0-9_-]{1,200})$/,
};

export const CLAUDE: OAuthClient = {
  name: "Claude",
  origin: "https://claude.ai",
  redirectUri: /^https:\/\/claude\.ai\/api\/mcp\/auth_callback$/,
};

export interface OAuthServerConfig {
  /** Adressen verktøyene ligger på. */
  resourcePath: string;
  /** Utstederen har en egen sti, så oppdagelsen bare gjelder `resourcePath`. */
  issuerPath: string;
  consentPath: string;
  scope: string;
  resourceName: string;
  clients: readonly OAuthClient[];
}

/** Et hemmelig token. Bare hashen lagres. */
export const generateSecret = (prefix: string) =>
  `${prefix}${randomBytes(32).toString("base64url")}`;

/** SHA-256 (hex) av en kode eller et token. */
export const hashSecret = (secret: string) =>
  createHash("sha256").update(secret, "utf8").digest("hex");

export interface AuthorizationRequest {
  clientId: string;
  /** Navnet på KI-tjenesten, for samtykket og oversikten. */
  clientName: string;
  redirectUri: string;
  codeChallenge: string;
  state: string | null;
}

/** Adressefeltene til en Next-side. Et felt som står flere ganger, er ugyldig i OAuth og regnes som manglende. */
export function authorizationQuery(
  searchParams: Record<string, string | string[] | undefined>,
): URLSearchParams {
  return new URLSearchParams(
    Object.entries(searchParams).filter(
      (field): field is [string, string] => typeof field[1] === "string",
    ),
  );
}

export type AuthorizationOutcome =
  | { kind: "ok"; request: AuthorizationRequest }
  /** Feil som klienten skal få vite om. */
  | { kind: "redirect"; url: string }
  /** Ukjent klient eller tilbakeadresse: nettleseren skal ikke sendes noe sted. */
  | { kind: "unknown_client" };

/** Svaret på samtykket: adressen nettleseren skal til, eller en feil brukeren får se. */
export type ConsentAnswer = { url: string } | { error: string };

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

export type OAuthServer = ReturnType<typeof createOAuthServer>;

export function createOAuthServer(config: OAuthServerConfig) {
  const issuerUrl = () => `${resolveSiteUrl()}${config.issuerPath}`;
  const resourceUrl = () => `${resolveSiteUrl()}${config.resourcePath}`;

  /** RFC 9728. */
  const protectedResourceMetadata = () => ({
    resource: resourceUrl(),
    authorization_servers: [issuerUrl()],
    bearer_methods_supported: ["header"],
    scopes_supported: [config.scope],
    resource_name: config.resourceName,
  });

  /** RFC 8414. */
  const authorizationServerMetadata = () => ({
    issuer: issuerUrl(),
    authorization_endpoint: `${resolveSiteUrl()}${config.consentPath}`,
    token_endpoint: `${issuerUrl()}/token`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    // Et fornyelsestoken utstedes alltid; offline_access godtas fordi noen klienter ber om det.
    scopes_supported: [config.scope, "offline_access"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  });

  /** Klienten forespørselen kommer fra, når både id-en og tilbakeadressen hører til samme kjente tjeneste. */
  function knownClient(clientId: string, redirectUri: string): OAuthClient | undefined {
    if (clientId.length > 500 || !URL.canParse(clientId)) return undefined;
    const url = new URL(clientId);
    if (url.username !== "" || url.password !== "") return undefined;
    return config.clients.find(
      (client) => client.origin === url.origin && client.redirectUri.test(redirectUri),
    );
  }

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

  const approvedRedirect = (request: AuthorizationRequest, code: string) =>
    redirectBack(request, { code });

  const deniedRedirect = (request: AuthorizationRequest) =>
    redirectBack(request, {
      error: "access_denied",
      error_description: "Tilkoblingen ble avbrutt.",
    });

  const isOwnResource = (resource: string | null) =>
    resource === null || resource.replace(/\/$/, "") === resourceUrl();

  function parseAuthorizationRequest(query: URLSearchParams): AuthorizationOutcome {
    const clientId = query.get("client_id") ?? "";
    const redirectUri = query.get("redirect_uri") ?? "";
    const client = knownClient(clientId, redirectUri);
    if (client === undefined) return { kind: "unknown_client" };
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
    if (
      query.get("code_challenge_method") !== "S256" ||
      !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)
    ) {
      return fail("invalid_request", "PKCE med S256 kreves");
    }
    if (!isOwnResource(query.get("resource"))) {
      return fail("invalid_target", `resource må være ${resourceUrl()}`);
    }
    return {
      kind: "ok",
      request: { clientId, clientName: client.name, redirectUri, codeChallenge, state },
    };
  }

  /** Token-endepunktet: veksler inn en kode, eller fornyer en tilkobling. */
  async function handleTokenRequest(
    form: URLSearchParams,
    store: OAuthGrantStore,
    newSecret: () => string,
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
    const issued: TokenPair = { accessToken: newSecret(), refreshToken: newSecret() };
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
    if (!granted)
      return tokenError("invalid_grant", "Koden eller tokenet er ugyldig eller utløpt.");
    return {
      status: 200,
      body: {
        access_token: issued.accessToken,
        token_type: "Bearer",
        expires_in: ACCESS_TOKEN_SECONDS,
        refresh_token: issued.refreshToken,
        scope: config.scope,
      },
    };
  }

  return {
    config,
    protectedResourceMetadata,
    authorizationServerMetadata,
    /** Går i `WWW-Authenticate`, så klienten finner innloggingen. */
    resourceMetadataUrl: () =>
      `${resolveSiteUrl()}/.well-known/oauth-protected-resource${config.resourcePath}`,
    parseAuthorizationRequest,
    approvedRedirect,
    deniedRedirect,
    handleTokenRequest,
  };
}
