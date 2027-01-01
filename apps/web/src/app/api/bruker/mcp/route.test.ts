import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserAgentAccess } from "@/lib/supabase/user-agent";

const authenticateUserAgent =
  vi.fn<(client: unknown, token: string | null) => Promise<UserAgentAccess>>();
const loadMenuData = vi.fn();
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({}) }));
vi.mock("@/lib/supabase/user-agent", () => ({ authenticateUserAgent }));
vi.mock("@/lib/user-agent/data", () => ({ loadMenuData }));
const openAgentCalendar = vi.fn();
vi.mock("@/lib/user-agent/calendar", () => ({ openAgentCalendar }));

const { POST } = await import("./route");

const post = (message: unknown, authorization?: string) =>
  POST(
    new NextRequest("https://www.etiskmat.no/api/bruker/mcp", {
      method: "POST",
      headers: authorization ? { authorization } : {},
      body: JSON.stringify(message),
    }),
  );
const TOKEN = `emu_${"a".repeat(43)}`;
const ANNE = { kind: "ok", userId: "anne", connectionId: "annes" } as const;
const profile = {
  jsonrpc: "2.0",
  id: 1,
  method: "tools/call",
  params: { name: "get_my_food_profile", arguments: {} },
};

describe("MCP for brukerens egen KI-agent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("viser klienten innloggingen når tokenet mangler eller ikke gjelder", async () => {
    authenticateUserAgent.mockResolvedValue({ kind: "denied" });
    const response = await post(profile);
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toMatch(
      /resource_metadata="https?:\/\/[^"]+\/\.well-known\/oauth-protected-resource\/api\/bruker\/mcp"/,
    );
    expect(authenticateUserAgent).toHaveBeenCalledWith(expect.anything(), null);
    expect(loadMenuData).not.toHaveBeenCalled();
  });

  it("henter dataene til brukeren tokenet hører til, uansett hva meldingen sier", async () => {
    authenticateUserAgent.mockResolvedValue(ANNE);
    loadMenuData.mockRejectedValue(new Error("hemmelig detalj"));
    const response = await post({ ...profile, userId: "bo" }, `Bearer ${TOKEN}`);
    expect(authenticateUserAgent).toHaveBeenCalledWith(expect.anything(), TOKEN);
    expect(loadMenuData.mock.calls).toEqual([[{}, "anne"]]);
    // Interne feil sendes ikke videre til KI-tjenesten.
    expect(await response.text()).not.toContain("hemmelig");
  });

  it("åpner bare kalenderen til brukeren tokenet hører til, og bare når et verktøy trenger den", async () => {
    authenticateUserAgent.mockResolvedValue(ANNE);
    loadMenuData.mockResolvedValue({});
    openAgentCalendar.mockResolvedValue("not_allowed");
    await post(profile, `Bearer ${TOKEN}`);
    expect(openAgentCalendar).not.toHaveBeenCalled();
    const call = { name: "get_calendar", arguments: {} };
    const response = await post({ ...profile, params: call }, `Bearer ${TOKEN}`);
    expect(openAgentCalendar.mock.calls).toEqual([[{}, ANNE]]);
    expect(await response.text()).toContain("ikke gitt deg lov");
  });

  it("slipper ingen inn når grensa er nådd eller tilgangen ikke kan avgjøres", async () => {
    authenticateUserAgent.mockResolvedValueOnce({ kind: "limited" });
    const limited = await post(profile, `Bearer ${TOKEN}`);
    expect([limited.status, limited.headers.get("retry-after")]).toEqual([429, "60"]);
    authenticateUserAgent.mockRejectedValueOnce(new Error("nede"));
    expect((await post(profile, `Bearer ${TOKEN}`)).status).toBe(503);
    expect(loadMenuData).not.toHaveBeenCalled();
  });
});
