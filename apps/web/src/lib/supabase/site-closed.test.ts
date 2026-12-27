import { describe, expect, it } from "vitest";
import { isPublicWhenSiteClosed } from "./admin-allowlist";

describe("isPublicWhenSiteClosed", () => {
  it("holder innloggings-/auth-flyten åpen", () => {
    expect(isPublicWhenSiteClosed("/konto")).toBe(true);
    expect(isPublicWhenSiteClosed("/auth/confirm")).toBe(true);
    expect(isPublicWhenSiteClosed("/robots.txt")).toBe(true);
  });

  it("slipper agent-API-et gjennom (egen nøkkelautentisering, ADR 0177), men ingen andre API-stier", () => {
    expect(isPublicWhenSiteClosed("/api/agent")).toBe(true);
    expect(isPublicWhenSiteClosed("/api/agent/annet")).toBe(false);
    expect(isPublicWhenSiteClosed("/api/agenter")).toBe(false);
    expect(isPublicWhenSiteClosed("/api/sok/forhandsvisning")).toBe(false);
    expect(isPublicWhenSiteClosed("/api/mcp")).toBe(true);
    expect(isPublicWhenSiteClosed("/api/mcp/emk_abc")).toBe(true);
    expect(isPublicWhenSiteClosed("/api/mcp/emk_abc/mer")).toBe(false);
    expect(isPublicWhenSiteClosed("/api/mcpx")).toBe(false);
    // ChatGPT henter tokener her; samtykket krever innlogget admin (#812).
    expect(isPublicWhenSiteClosed("/api/oauth/token")).toBe(true);
    expect(isPublicWhenSiteClosed("/api/oauthx")).toBe(false);
    expect(isPublicWhenSiteClosed("/admin/koble-til")).toBe(false);
    // Brukernes egne KI-agenter har egen innlogging (#838).
    expect(isPublicWhenSiteClosed("/api/bruker/mcp")).toBe(true);
    expect(isPublicWhenSiteClosed("/api/bruker/oauth/token")).toBe(true);
    expect(isPublicWhenSiteClosed("/api/bruker")).toBe(false);
    expect(isPublicWhenSiteClosed("/api/bruker/mcp/annet")).toBe(false);
    // OAuth-oppdagelse må gi 404, ikke innloggingssiden (ellers krever claude.ai OAuth).
    expect(isPublicWhenSiteClosed("/.well-known/oauth-protected-resource/api/mcp/emk_abc")).toBe(
      true,
    );
    expect(isPublicWhenSiteClosed("/.well-known/oauth-authorization-server")).toBe(true);
    expect(isPublicWhenSiteClosed("/.well-known/annet")).toBe(false);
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
