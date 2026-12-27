import { afterEach, describe, expect, it, vi } from "vitest";
import { imageOAuth } from "@/lib/agent-api/oauth";
import { userOAuth } from "./oauth";

vi.mock("server-only", () => ({}));

/* De felles OAuth-reglene er testet i `lib/agent-api/oauth.test.ts`. Her testes det som er eget for brukerne. */

const VALID = {
  client_id: "https://chatgpt.com/oauth/abc/client.json",
  redirect_uri: "https://chatgpt.com/connector/oauth/abc_123",
  response_type: "code",
  code_challenge: "a".repeat(43),
  code_challenge_method: "S256",
};
const authorize = (changes: Record<string, string> = {}, server = userOAuth) =>
  server.parseAuthorizationRequest(new URLSearchParams({ ...VALID, ...changes }));

const CLAUDE = {
  client_id: "https://claude.ai/oauth/mcp-oauth-client-metadata",
  redirect_uri: "https://claude.ai/api/mcp/auth_callback",
};

describe("innloggingen for brukernes egne KI-agenter", () => {
  it("er adskilt fra innloggingen for bildene", () => {
    const [mine, images] = [userOAuth, imageOAuth].map((server) => ({
      ...server.protectedResourceMetadata(),
      ...server.authorizationServerMetadata(),
    }));
    for (const field of [
      "resource",
      "issuer",
      "token_endpoint",
      "authorization_endpoint",
    ] as const) {
      expect(mine![field]).not.toBe(images![field]);
    }
    expect(mine!.scopes_supported).toEqual(["meny.les", "offline_access"]);
    // Et samtykke til den ene adressen kan ikke gjelde den andre.
    expect(authorize({ resource: images!.resource }).kind).toBe("redirect");
    expect(authorize({ resource: mine!.resource }, imageOAuth).kind).toBe("redirect");
  });

  it("godtar ChatGPT og Claude, men ikke den enes adresse med den andres tilbakeadresse", () => {
    expect(authorize()).toMatchObject({ kind: "ok", request: { clientName: "ChatGPT" } });
    expect(authorize(CLAUDE)).toMatchObject({ kind: "ok", request: { clientName: "Claude" } });
    expect(authorize({ client_id: CLAUDE.client_id }).kind).toBe("unknown_client");
    expect(authorize({ redirect_uri: CLAUDE.redirect_uri }).kind).toBe("unknown_client");
    expect(authorize({ ...CLAUDE, redirect_uri: `${CLAUDE.redirect_uri}/x` }).kind).toBe(
      "unknown_client",
    );
    // Bildene er bare for ChatGPT.
    expect(authorize(CLAUDE, imageOAuth).kind).toBe("unknown_client");
  });
});

describe("authenticateUserAgent", () => {
  afterEach(() => vi.unstubAllEnvs());

  type Row = { user_id: string; scope: string; limited: boolean };
  async function authenticate(
    row: Row | null,
    account: { data: { user: unknown }; error: unknown },
    token: string | null = "emu_token",
  ) {
    vi.stubEnv("ADMIN_EMAILS", "anne@example.org");
    const rpc = vi.fn(async () => ({ data: row === null ? [] : [row], error: null }));
    const getUserById = vi.fn(async () => account);
    const { authenticateUserAgent } = await import("@/lib/supabase/user-agent");
    const client = { rpc, auth: { admin: { getUserById } } };
    return { result: await authenticateUserAgent(client as never, token), rpc, getUserById };
  }
  const row: Row = { user_id: "anne", scope: "meny.les", limited: false };
  const account = (email: string) => ({ data: { user: { id: "anne", email } }, error: null });
  const gone = (status: number) => ({
    data: { user: null },
    error: { status, name: "AuthApiError" },
  });

  it("gir brukeren tokenet hører til, og sender bare hashen til databasen", async () => {
    const { result, rpc, getUserById } = await authenticate(row, account("anne@example.org"));
    expect(result).toEqual({ kind: "ok", userId: "anne" });
    expect(getUserById).toHaveBeenCalledWith("anne");
    expect(JSON.stringify(rpc.mock.calls)).not.toContain("emu_token");
  });

  it.each([
    ["ukjent token", null, account("anne@example.org")],
    ["et annet omfang", { ...row, scope: "bilder" }, account("anne@example.org")],
    ["slettet konto", row, gone(404)],
    ["konto uten tilgang mens nettstedet er stengt", row, account("bo@example.org")],
  ])("avviser %s", async (_name, found, user) => {
    expect((await authenticate(found, user)).result).toEqual({ kind: "denied" });
  });

  it("spør ikke databasen uten token, og gir ikke tilgang når kontoen ikke kan slås opp", async () => {
    const { result, rpc } = await authenticate(row, account("anne@example.org"), null);
    expect(result).toEqual({ kind: "denied" });
    expect(rpc).not.toHaveBeenCalled();
    await expect(authenticate(row, gone(500))).rejects.toThrow();
  });
});
