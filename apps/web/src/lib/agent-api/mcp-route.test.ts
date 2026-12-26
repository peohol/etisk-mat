import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => null }));
vi.mock("./ports", () => ({ createWebAgentApiPorts: () => ({}) }));

const { mcpHttpResponse } = await import("./mcp-route");

const REJECTED = {
  status: 401 as const,
  body: { jsonrpc: "2.0" as const, id: null, error: { code: -32001, message: "Ukjent nøkkel." } },
};

describe("MCP-svar ved avvist nøkkel", () => {
  it("nøkkel i header gir 401 med WWW-Authenticate", () => {
    const response = mcpHttpResponse(REJECTED, "header");
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Bearer");
    // Slik finner ChatGPT innloggingen (#812).
    expect(response.headers.get("www-authenticate")).toMatch(
      /resource_metadata="https?:\/\/[^"]+\/\.well-known\/oauth-protected-resource\/api\/mcp"/,
    );
  });

  it("nøkkel i adressen gir 403 uten WWW-Authenticate, så claude.ai ikke starter OAuth", () => {
    const response = mcpHttpResponse(REJECTED, "path");
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toBeNull();
  });

  it("notifikasjoner og vanlige svar går uendret gjennom", async () => {
    expect(mcpHttpResponse({ status: 202, body: null }, "path").status).toBe(202);
    const ok = mcpHttpResponse(
      { status: 200, body: { jsonrpc: "2.0", id: 1, result: {} } },
      "path",
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
  });
});
