import { beforeEach, describe, expect, it, vi } from "vitest";
import { isPublicWhenSiteClosed } from "@/lib/supabase/admin-allowlist";

const session = vi.hoisted(() => ({ user: vi.fn(), load: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  getAuthenticatedUser: session.user,
  createSupabaseAuthClient: async () => "brukerens klient",
}));
vi.mock("@/lib/supabase/my-data", () => ({ loadMyData: session.load }));

const { GET } = await import("./route");
const ANNE = { id: "00000000-0000-4000-8000-00000000000a", email: "anne@example.org" };

describe("nedlasting av egne data", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    session.user.mockResolvedValue(ANNE);
    session.load.mockResolvedValue({ Favoritter: [{ nr: 1 }] });
  });

  it("gir den innloggede sin egen fil, som aldri mellomlagres", async () => {
    const response = await GET();
    expect(session.load).toHaveBeenCalledWith("brukerens klient", ANNE.id);
    expect(await response.json()).toMatchObject({ "E-post": ANNE.email, Favoritter: [{ nr: 1 }] });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-disposition")).toContain("attachment");
  });

  it("gir ingenting uten innlogging", async () => {
    session.user.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect(session.load).not.toHaveBeenCalled();
  });

  it("gir ingen fil når noe ikke kunne hentes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    session.load.mockRejectedValue(new Error("nede"));
    expect((await GET()).status).toBe(500);
  });

  it("virker på samme vilkår som kontosiden mens nettstedet er stengt", () => {
    expect(isPublicWhenSiteClosed("/konto/mine-data")).toBe(true);
  });
});
