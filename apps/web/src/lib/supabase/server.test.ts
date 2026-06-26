import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock cookie-lageret (next/headers) og @supabase/ssr slik at vi kan styre nøyaktig hva
// client.auth.getUser() returnerer, og dermed teste retry-logikken i getAuthenticatedUser.
const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => [], set: () => {} }),
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getUser } }),
}));

import { getAuthenticatedUser } from "./server";

const ORIGINAL = { ...process.env };
const USER = { id: "u-1", email: "meg@example.com" };
const retryableError = { name: "AuthRetryableFetchError", message: "service unavailable" };
const sessionMissingError = { name: "AuthSessionMissingError", message: "Auth session missing!" };

beforeEach(() => {
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_ANON_KEY = "sb_publishable_test";
  getUser.mockReset();
});

afterEach(() => {
  process.env = { ...ORIGINAL };
});

describe("getAuthenticatedUser", () => {
  it("returnerer brukeren ved gyldig økt", async () => {
    getUser.mockResolvedValueOnce({ data: { user: USER }, error: null });
    await expect(getAuthenticatedUser()).resolves.toEqual({ id: USER.id, email: USER.email });
    expect(getUser).toHaveBeenCalledTimes(1);
  });

  it("returnerer null med en gang ved «ingen økt» (ikke retrybar), uten nye forsøk", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: sessionMissingError });
    await expect(getAuthenticatedUser()).resolves.toBeNull();
    expect(getUser).toHaveBeenCalledTimes(1);
  });

  it("prøver på nytt ved forbigående nettverksfeil og lykkes når tjenesten svarer", async () => {
    getUser
      .mockResolvedValueOnce({ data: { user: null }, error: retryableError })
      .mockResolvedValueOnce({ data: { user: null }, error: retryableError })
      .mockResolvedValueOnce({ data: { user: USER }, error: null });
    await expect(getAuthenticatedUser()).resolves.toEqual({ id: USER.id, email: USER.email });
    expect(getUser).toHaveBeenCalledTimes(3);
  });

  it("gir opp (null) etter at forsøkene er brukt opp ved vedvarende nettverksfeil", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: retryableError });
    await expect(getAuthenticatedUser()).resolves.toBeNull();
    // 1 første forsøk + 2 nye forsøk = 3
    expect(getUser).toHaveBeenCalledTimes(3);
  });
});
