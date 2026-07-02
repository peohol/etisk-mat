import { describe, expect, it } from "vitest";
import { WIKIBOOKS_COOKBOOK_SEED, cookbookPageUrl } from "./seed";

describe("Wikibooks Cookbook-frøliste (ADR 0086)", () => {
  it("er et lite, kuratert utvalg på «Cookbook:»-navnerommet", () => {
    expect(WIKIBOOKS_COOKBOOK_SEED.length).toBeGreaterThanOrEqual(3);
    // Fortsatt et kuratert, lite utvalg – ikke hele Cookbook (databasevern, ADR 0051).
    expect(WIKIBOOKS_COOKBOOK_SEED.length).toBeLessThanOrEqual(25);
    for (const seed of WIKIBOOKS_COOKBOOK_SEED) {
      expect(seed.title.startsWith("Cookbook:")).toBe(true);
      expect(seed.note.length).toBeGreaterThan(0);
    }
    // Ingen duplikater.
    const titles = WIKIBOOKS_COOKBOOK_SEED.map((s) => s.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("bygger gyldige side-URL-er på en.wikibooks.org (mellomrom → understrek)", () => {
    const url = cookbookPageUrl("Cookbook:Tomato Soup");
    expect(url).toBe("https://en.wikibooks.org/wiki/Cookbook:Tomato_Soup");
    expect(() => new URL(url)).not.toThrow();
    expect(new URL(url).hostname).toBe("en.wikibooks.org");
  });
});
