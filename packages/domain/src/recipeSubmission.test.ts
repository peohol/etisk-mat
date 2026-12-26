import { describe, expect, it } from "vitest";
import { RecipeSubmission, buildRecipeSubmission } from "./recipeSubmission";

const CTX = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", now: "2026-06-26T12:00:00.000Z" };

describe("buildRecipeSubmission", () => {
  it("bygger en gyldig innboks-innsending med status «inbox» og server-satte felter", () => {
    const s = buildRecipeSubmission(
      { rawText: "  Pannekaker\n2 egg, 3 dl melk  ", sourceTitle: "Mormors oppskrift" },
      CTX,
    );
    expect(() => RecipeSubmission.parse(s)).not.toThrow();
    expect(s.id).toBe(CTX.id);
    expect(s.rawText).toBe("Pannekaker\n2 egg, 3 dl melk"); // trimmet
    expect(s.sourceTitle).toBe("Mormors oppskrift");
    expect(s.status).toBe("inbox");
    expect(s.createdAt).toBe(CTX.now);
    expect(s.updatedAt).toBe(CTX.now);
  });

  it("utelater tomme/whitespace-only valgfrie felter (blir undefined, ikke tomme strenger)", () => {
    const s = buildRecipeSubmission(
      { rawText: "tekst", sourceTitle: "   ", sourceUrl: "", note: "  " },
      CTX,
    );
    expect(s.sourceTitle).toBeUndefined();
    expect(s.sourceUrl).toBeUndefined();
    expect(s.note).toBeUndefined();
  });

  it("beholder gyldig kilde-URL og notat", () => {
    const s = buildRecipeSubmission(
      { rawText: "tekst", sourceUrl: "https://eksempel.no/oppskrift", note: "fra bok" },
      CTX,
    );
    expect(s.sourceUrl).toBe("https://eksempel.no/oppskrift");
    expect(s.note).toBe("fra bok");
  });

  it("godtar bare en lenke, i lenkefeltet eller limt inn som tekst", () => {
    const url = "https://en.wikibooks.org/wiki/Cookbook:Falafel";
    for (const input of [{ rawText: "", sourceUrl: url }, { rawText: ` ${url}\n` }]) {
      expect(buildRecipeSubmission(input, CTX)).toMatchObject({ rawText: url, sourceUrl: url });
    }
    expect(buildRecipeSubmission({ rawText: `Se ${url}` }, CTX).sourceUrl).toBeUndefined();
  });

  it("kaster på tom oppskriftstekst", () => {
    expect(() => buildRecipeSubmission({ rawText: "   " }, CTX)).toThrow();
  });

  it("kaster på ugyldig kilde-URL", () => {
    expect(() =>
      buildRecipeSubmission({ rawText: "tekst", sourceUrl: "ikke en url" }, CTX),
    ).toThrow();
  });

  it("avviser ikke-http(s)-skjemaer (javascript:/data:) som ellers rendres som lenke", () => {
    expect(() =>
      buildRecipeSubmission({ rawText: "tekst", sourceUrl: "javascript:alert(1)" }, CTX),
    ).toThrow();
    expect(() =>
      buildRecipeSubmission({ rawText: "tekst", sourceUrl: "data:text/html,<script>" }, CTX),
    ).toThrow();
  });
});

describe("RecipeSubmission schema", () => {
  it("defaulter status til «inbox» når den utelates", () => {
    const parsed = RecipeSubmission.parse({
      id: CTX.id,
      rawText: "tekst",
      createdAt: CTX.now,
      updatedAt: CTX.now,
    });
    expect(parsed.status).toBe("inbox");
  });

  it("avviser ukjent status", () => {
    expect(() =>
      RecipeSubmission.parse({
        id: CTX.id,
        rawText: "tekst",
        status: "published",
        createdAt: CTX.now,
        updatedAt: CTX.now,
      }),
    ).toThrow();
  });
});
