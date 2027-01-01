import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, createNonce } from "./content-security-policy";

const directive = (policy: string, name: string) =>
  policy
    .split("; ")
    .find((part) => part.startsWith(`${name} `))
    ?.split(" ")
    .slice(1);

describe("contentSecurityPolicy", () => {
  it("slipper bare til skript med sidens nonce", () => {
    const scripts = directive(contentSecurityPolicy("abc"), "script-src");
    expect(scripts).toEqual(["'self'", "'nonce-abc'", "'strict-dynamic'"]);
  });

  it("tillater bilder fra lageret, men bare derfra", () => {
    const images = (storageUrl?: string) =>
      directive(contentSecurityPolicy("abc", { storageUrl }), "img-src");
    expect(images("https://x.supabase.co/rest")).toContain("https://x.supabase.co");
    for (const missing of [undefined, "", "ikke en adresse"]) {
      expect(images(missing)).toEqual(["'self'", "blob:", "data:"]);
    }
  });

  it("åpner for eval bare under utvikling", () => {
    expect(contentSecurityPolicy("abc")).not.toContain("unsafe-eval");
    expect(contentSecurityPolicy("abc", { development: true })).toContain("unsafe-eval");
  });

  it("lager en ny nonce hver gang, med tegn som er gyldige i en CSP", () => {
    expect(createNonce()).toMatch(/^[A-Za-z0-9+/]{20,}={0,2}$/);
    expect(createNonce()).not.toBe(createNonce());
  });
});
