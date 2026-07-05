import { describe, expect, it } from "vitest";
import { isPublicWhenSiteClosed } from "./admin-allowlist";

describe("isPublicWhenSiteClosed", () => {
  it("holder innloggings-/auth-flyten åpen", () => {
    expect(isPublicWhenSiteClosed("/konto")).toBe(true);
    expect(isPublicWhenSiteClosed("/auth/callback")).toBe(true);
    expect(isPublicWhenSiteClosed("/auth/confirm")).toBe(true);
    expect(isPublicWhenSiteClosed("/auth/reset")).toBe(true);
    expect(isPublicWhenSiteClosed("/robots.txt")).toBe(true);
  });

  it("stenger alt annet (krever innlogget admin)", () => {
    expect(isPublicWhenSiteClosed("/")).toBe(false);
    expect(isPublicWhenSiteClosed("/oppskrifter")).toBe(false);
    expect(isPublicWhenSiteClosed("/oppskrifter/pizza")).toBe(false);
    expect(isPublicWhenSiteClosed("/ingredienser")).toBe(false);
    expect(isPublicWhenSiteClosed("/admin")).toBe(false);
    expect(isPublicWhenSiteClosed("/sitemap.xml")).toBe(false);
  });

  it("lar seg ikke lure av stier som bare starter likt", () => {
    // «/kontor» skal ikke matche «/konto».
    expect(isPublicWhenSiteClosed("/kontoret")).toBe(false);
    expect(isPublicWhenSiteClosed("/authentisering")).toBe(false);
  });
});
