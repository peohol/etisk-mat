import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/** Supabase-klienten er byttet ut. Den kan fornye økten (setAll) slik den ekte gjør under getUser(). */
type SetAll = (cookies: { name: string; value: string; options: object }[]) => void;
const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }));
vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, options: { cookies: { setAll: SetAll } }) => ({
    auth: { getUser: () => getUser(options.cookies.setAll) },
  }),
}));

import { middleware } from "./middleware";

const ADMIN = { id: "u-1", email: "admin@example.test" };
const request = (path = "/admin") => new NextRequest(`https://example.test${path}`);

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_ANON_KEY", "sb_publishable_test");
  vi.stubEnv("ADMIN_EMAILS", ADMIN.email);
  getUser.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe("middleware", () => {
  it("sender en utlogget bruker til innloggingen, med veien tilbake", async () => {
    getUser.mockResolvedValue({
      data: { user: null },
      error: { name: "AuthSessionMissingError", message: "" },
    });
    const response = await middleware(request("/admin/koble-til?state=xyz"));
    const target = new URL(response.headers.get("location") ?? "");
    expect(target.pathname).toBe("/konto");
    expect(target.searchParams.get("neste")).toBe("/admin/koble-til?state=xyz");
  });

  it("holder brukeren innlogget når Supabase svikter et øyeblikk", async () => {
    getUser
      .mockResolvedValueOnce({
        data: { user: null },
        error: { name: "AuthRetryableFetchError", message: "" },
      })
      .mockResolvedValueOnce({ data: { user: ADMIN }, error: null });
    const response = await middleware(request());
    expect(response.headers.get("location")).toBeNull();
  });

  it("tar med en nettopp fornyet økt når brukeren sendes videre", async () => {
    getUser.mockImplementation(async (setAll: SetAll) => {
      setAll([{ name: "sb-auth-token", value: "ny", options: { path: "/", maxAge: 34_560_000 } }]);
      return { data: { user: { id: "u-2", email: "ikke-admin@example.test" } }, error: null };
    });
    const response = await middleware(request());
    expect(response.headers.get("location")).toContain("/konto");
    expect(response.cookies.get("sb-auth-token")).toMatchObject({
      value: "ny",
      maxAge: 34_560_000,
    });
  });
});
