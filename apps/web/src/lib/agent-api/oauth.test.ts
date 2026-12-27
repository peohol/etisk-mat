import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { OAuthGrantStore } from "@/lib/oauth/server";
import { imageOAuth } from "./oauth";

const {
  approvedRedirect,
  authorizationServerMetadata,
  deniedRedirect,
  handleTokenRequest,
  parseAuthorizationRequest,
  protectedResourceMetadata,
} = imageOAuth;

const CLIENT = "https://chatgpt.com/oauth/abc/client.json";
const REDIRECT = "https://chatgpt.com/connector/oauth/abc_123";
const VERIFIER = "v".repeat(50);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");
const RESOURCE = protectedResourceMetadata().resource;
const ISSUER = authorizationServerMetadata().issuer;

const VALID = {
  client_id: CLIENT,
  redirect_uri: REDIRECT,
  response_type: "code",
  code_challenge: CHALLENGE,
  code_challenge_method: "S256",
  state: "tilstand",
  resource: RESOURCE,
};
const authorize = (changes: Record<string, string | null> = {}) => {
  const query = new URLSearchParams(VALID);
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) query.delete(name);
    else query.set(name, value);
  }
  return parseAuthorizationRequest(query);
};

describe("samtykkeforespørselen", () => {
  it("godtar begge ChatGPTs dokumenterte tilbakeadresser", () => {
    expect(authorize().kind).toBe("ok");
    expect(
      authorize({ redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect" }).kind,
    ).toBe("ok");
  });

  it.each([
    ["fremmed klient", { client_id: "https://ond.example/client.json" }],
    ["klient som ligner", { client_id: "https://chatgpt.com.ond.example/client.json" }],
    ["klient med brukernavn", { client_id: "https://ond@chatgpt.com/client.json" }],
    ["klient uten adresse", { client_id: "chatgpt" }],
    ["fremmed tilbakeadresse", { redirect_uri: "https://ond.example/connector/oauth/abc" }],
    ["annen side hos ChatGPT", { redirect_uri: "https://chatgpt.com/share/abc" }],
    ["sti som går oppover", { redirect_uri: "https://chatgpt.com/connector/oauth/../../share" }],
    ["tilbakeadresse med spørring", { redirect_uri: `${REDIRECT}?neste=https://ond.example` }],
    ["ukryptert tilbakeadresse", { redirect_uri: REDIRECT.replace("https", "http") }],
    ["manglende tilbakeadresse", { redirect_uri: null }],
  ])("%s: nettleseren sendes ingen steder", (_name, changes) => {
    expect(authorize(changes)).toEqual({ kind: "unknown_client" });
  });

  it.each([
    ["unsupported_response_type", { response_type: "token" }],
    ["invalid_request", { code_challenge_method: "plain" }],
    ["invalid_request", { code_challenge: null }],
    ["invalid_target", { resource: "https://ond.example/api/mcp" }],
  ])("%s meldes tilbake til ChatGPT med tilstand og utsteder", (error, changes) => {
    const outcome = authorize(changes);
    expect(outcome.kind).toBe("redirect");
    const url = new URL((outcome as { url: string }).url);
    expect(url.href.startsWith(`${REDIRECT}?`)).toBe(true);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      error,
      state: "tilstand",
      iss: ISSUER,
    });
  });

  it("svaret har kode eller avslag, aldri begge", () => {
    const outcome = authorize();
    if (outcome.kind !== "ok") throw new Error("ventet ok");
    expect(
      Object.fromEntries(new URL(approvedRedirect(outcome.request, "k1")).searchParams),
    ).toEqual({ code: "k1", state: "tilstand", iss: ISSUER });
    const denied = new URL(deniedRedirect(outcome.request)).searchParams;
    expect(denied.get("error")).toBe("access_denied");
    expect(denied.has("code")).toBe(false);
  });
});

describe("token-endepunktet", () => {
  function setup(granted = true) {
    const calls: unknown[] = [];
    const store: OAuthGrantStore = {
      exchangeCode: async (input) => (calls.push(input), granted),
      refresh: async (input) => (calls.push(input), granted),
    };
    let count = 0;
    const send = (form: Record<string, string>) =>
      handleTokenRequest(new URLSearchParams(form), store, () => `hemmelig-${++count}`);
    return { send, calls };
  }
  const EXCHANGE = {
    grant_type: "authorization_code",
    code: "k1",
    client_id: CLIENT,
    redirect_uri: REDIRECT,
    code_verifier: VERIFIER,
    resource: RESOURCE,
  };

  it("veksler inn koden med utfordringen regnet ut av verifikatoren", async () => {
    const { send, calls } = setup();
    expect(await send(EXCHANGE)).toEqual({
      status: 200,
      body: {
        access_token: "hemmelig-1",
        refresh_token: "hemmelig-2",
        token_type: "Bearer",
        expires_in: 3600,
        scope: "bilder",
      },
    });
    expect(calls).toEqual([
      {
        code: "k1",
        clientId: CLIENT,
        redirectUri: REDIRECT,
        codeChallenge: CHALLENGE,
        issued: { accessToken: "hemmelig-1", refreshToken: "hemmelig-2" },
      },
    ]);
  });

  it("gir ingen tokener når databasen sier nei", async () => {
    const reply = await setup(false).send(EXCHANGE);
    expect(reply).toMatchObject({ status: 400, body: { error: "invalid_grant" } });
    expect(JSON.stringify(reply)).not.toContain("hemmelig");
  });

  it.each([
    ["invalid_grant", { ...EXCHANGE, code_verifier: "kort" }],
    ["invalid_target", { ...EXCHANGE, resource: "https://ond.example" }],
    ["invalid_client", { ...EXCHANGE, client_secret: "x" }],
    ["unsupported_grant_type", { ...EXCHANGE, grant_type: "password" }],
  ])("%s uten å spørre databasen", async (error, form) => {
    const { send, calls } = setup();
    expect((await send(form)).body.error).toBe(error);
    expect(calls).toEqual([]);
  });

  it("fornyer med et nytt par", async () => {
    const { send, calls } = setup();
    const reply = await send({
      grant_type: "refresh_token",
      refresh_token: "gammel",
      client_id: CLIENT,
    });
    expect(reply.body.refresh_token).toBe("hemmelig-2");
    expect(calls).toMatchObject([{ refreshToken: "gammel", clientId: CLIENT }]);
  });
});
