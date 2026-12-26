import { describe, expect, it } from "vitest";
import { cookbookTitleFromUrl, crawlableRecipePage, submissionRoute } from "./submissionRoute";

describe("cookbookTitleFromUrl", () => {
  it.each([
    ["https://en.wikibooks.org/wiki/Cookbook:Red_Lentil_Soup", "Cookbook:Red Lentil Soup"],
    ["https://en.m.wikibooks.org/wiki/Cookbook:Falafel#Procedure", "Cookbook:Falafel"],
    ["https://en.wikibooks.org/wiki/Cookbook%3AFalafel?uselang=nb", "Cookbook:Falafel"],
    ["https://en.wikibooks.org/wiki/cookbook:Cr%C3%AApe", "Cookbook:Crêpe"],
  ])("leser tittelen fra %s", (url, title) => {
    expect(cookbookTitleFromUrl(url)).toBe(title);
  });

  it.each([
    "https://en.wikibooks.org/wiki/Python_Programming",
    "https://en.wikibooks.org/w/index.php?title=Cookbook:Falafel",
    "https://en.wikibooks.org/wiki/Cookbook:",
    "https://en.wikibooks.org/wiki/Cookbook:..%2F..%2Fw%2Fapi.php",
    "https://en.wikibooks.org/wiki/Cookbook:a%2F..%2F..%2F..%2Fw%2Fapi.php",
    "https://en.wikibooks.org/wiki/Cookbook:Falafel%3Faction=delete",
    "https://en.wikibooks.org/wiki/Cookbook:%E0%A4%A",
    "https://en.wikibooks.org.evil.example/wiki/Cookbook:Falafel",
    "https://www.allrecipes.com/wiki/Cookbook:Falafel",
    "ikke en url",
  ])("avviser %s", (url) => {
    expect(cookbookTitleFromUrl(url)).toBeNull();
  });
});

describe("submissionRoute", () => {
  it("skiller eget bidrag, lenke til godkjent kilde og andre lenker", () => {
    expect(submissionRoute({ sourceUrl: undefined })).toEqual({ kind: "own" });
    expect(submissionRoute({ sourceUrl: "https://www.etiskmat.no/blogg/x" })).toEqual({
      kind: "own",
    });
    expect(
      submissionRoute({ sourceUrl: "https://en.wikibooks.org/wiki/Cookbook:Falafel" }),
    ).toEqual({
      kind: "approved_link",
      page: {
        sourceRecordId: "src-wikibooks-cookbook",
        title: "Cookbook:Falafel",
        url: "https://en.wikibooks.org/wiki/Cookbook:Falafel",
      },
    });
    expect(submissionRoute({ sourceUrl: "https://www.allrecipes.com/recipe/1" })).toEqual({
      kind: "external",
    });
  });

  it("gir en side-URL som holder seg på kilden", () => {
    const page = crawlableRecipePage("https://en.m.wikibooks.org/wiki/Cookbook:Caprese_Salad");
    expect(page?.url).toBe("https://en.wikibooks.org/wiki/Cookbook:Caprese_Salad");
  });
});
