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

describe("innholdssikkerhet (CSP)", () => {
  const policyOf = (response: Response) => response.headers.get("content-security-policy") ?? "";
  const nonceOf = (response: Response) => /'nonce-([^']+)'/.exec(policyOf(response))?.[1];

  it("gir hver visning en ny nonce, og sender den samme videre til siden", async () => {
    getUser.mockResolvedValue({ data: { user: ADMIN }, error: null });
    const [first, second] = [await middleware(request()), await middleware(request())];
    expect(nonceOf(first)).toBeTruthy();
    expect(nonceOf(first)).not.toBe(nonceOf(second));
    expect(first.headers.get("x-middleware-request-x-nonce")).toBe(nonceOf(first));
    expect(first.headers.get("x-middleware-request-content-security-policy")).toBe(policyOf(first));
  });

  it("godtar ikke en nonce fra den som spør", async () => {
    getUser.mockResolvedValue({ data: { user: ADMIN }, error: null });
    const forged = new NextRequest("https://example.test/admin", { headers: { "x-nonce": "abc" } });
    const response = await middleware(forged);
    expect(response.headers.get("x-middleware-request-x-nonce")).toBe(nonceOf(response));
    expect(nonceOf(response)).not.toBe("abc");
  });

  it("gjelder også når økten fornyes, ved omdirigering og uten Supabase", async () => {
    getUser.mockImplementation(async (setAll: SetAll) => {
      setAll([{ name: "sb-auth-token", value: "ny", options: {} }]);
      return { data: { user: ADMIN }, error: null };
    });
    const renewed = await middleware(request());
    expect(renewed.headers.get("x-middleware-request-x-nonce")).toBe(nonceOf(renewed));

    getUser.mockResolvedValue({ data: { user: null }, error: null });
    expect(nonceOf(await middleware(request()))).toBeTruthy();

    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const open = await middleware(request());
    expect(open.headers.get("x-middleware-request-x-nonce")).toBe(nonceOf(open));
  });
});
