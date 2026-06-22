import { afterEach, describe, expect, it } from "vitest";
import { adminEmailAllowlist, isAdminEmail } from "./admin-allowlist";
import { isCurrentUserAdmin } from "./admin-auth";

const ORIGINAL = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL };
});

describe("adminEmailAllowlist", () => {
  it("er tom når ADMIN_EMAILS ikke er satt", () => {
    delete process.env.ADMIN_EMAILS;
    expect(adminEmailAllowlist()).toEqual([]);
  });

  it("splitter på komma og mellomrom og normaliserer til små bokstaver", () => {
    process.env.ADMIN_EMAILS = "  Meg@Example.com,  kollega@example.com\n tredje@x.no ";
    expect(adminEmailAllowlist()).toEqual([
      "meg@example.com",
      "kollega@example.com",
      "tredje@x.no",
    ]);
  });

  it("ignorerer tomme felt", () => {
    process.env.ADMIN_EMAILS = ",, a@b.no ,,";
    expect(adminEmailAllowlist()).toEqual(["a@b.no"]);
  });
});

describe("isAdminEmail", () => {
  it("matcher uavhengig av store/små bokstaver", () => {
    process.env.ADMIN_EMAILS = "meg@example.com";
    expect(isAdminEmail("Meg@Example.com")).toBe(true);
    expect(isAdminEmail("annen@example.com")).toBe(false);
    expect(isAdminEmail(null)).toBe(false);
    expect(isAdminEmail(undefined)).toBe(false);
  });
});

describe("isCurrentUserAdmin (dev-modus uten Supabase)", () => {
  it("slipper gjennom når ingen Supabase-URL er satt (lokal/CI dev)", async () => {
    delete process.env.SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    await expect(isCurrentUserAdmin()).resolves.toBe(true);
  });
});
