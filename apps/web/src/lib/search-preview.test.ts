import { describe, expect, it } from "vitest";
import {
  filterSearchPreview,
  SEARCH_PREVIEW_GROUP_LIMIT,
  type SearchPreviewData,
} from "./search-preview";

/**
 * Filtreringen bak forhåndsvisningen av søketreff: substring-matching på ferdigbygd søketekst,
 * gruppert (favoritter / oppskrifter / ingredienser), opptil 3 av hver, og favoritt-treff holdes
 * ute av de generelle gruppene (dedup på href).
 */

const data: SearchPreviewData = {
  recipes: [
    { slug: "pasta-carbonara", title: "Pasta carbonara", searchText: "pasta carbonara egg bacon" },
    { slug: "tomatsuppe", title: "Tomatsuppe", searchText: "tomatsuppe tomat fløte" },
  ],
  ingredients: [
    { slug: "tomat", name: "Tomat", sub: "grønnsak", searchText: "tomat grønnsak" },
    { slug: "egg", name: "Egg", sub: "egg", searchText: "egg" },
  ],
  favorites: [
    {
      kind: "recipe",
      title: "Tomatsuppe",
      href: "/oppskrifter/tomatsuppe",
      searchText: "tomatsuppe tomat fløte",
    },
  ],
};

describe("filterSearchPreview", () => {
  it("tom streng → ingen treff (forhåndsvisningen vises kun når man har skrevet noe)", () => {
    const hits = filterSearchPreview(data, "   ");
    expect(hits).toEqual({ favorites: [], recipes: [], ingredients: [] });
  });

  it("matcher substring, uavhengig av store/små bokstaver, i alle tre gruppene", () => {
    const hits = filterSearchPreview(data, "TOMAT");
    expect(hits.favorites.map((f) => f.href)).toEqual(["/oppskrifter/tomatsuppe"]);
    // Oppskriften tomatsuppe er allerede en favoritt → utelatt fra oppskriftsgruppa (dedup på href).
    expect(hits.recipes.map((r) => r.slug)).toEqual([]);
    expect(hits.ingredients.map((i) => i.slug)).toEqual(["tomat"]);
  });

  it("matcher i ferdigbygd søketekst (ingrediens i oppskriften), ikke bare tittel", () => {
    const hits = filterSearchPreview(data, "bacon");
    expect(hits.recipes.map((r) => r.slug)).toEqual(["pasta-carbonara"]);
  });

  it("kapper hver gruppe til grensen", () => {
    const many: SearchPreviewData = {
      recipes: Array.from({ length: 5 }, (_, i) => ({
        slug: `r${i}`,
        title: `Rett ${i}`,
        searchText: `rett ${i} eple`,
      })),
      ingredients: [],
      favorites: [],
    };
    const hits = filterSearchPreview(many, "eple");
    expect(hits.recipes).toHaveLength(SEARCH_PREVIEW_GROUP_LIMIT);
  });

  it("ingen treff → tomme grupper", () => {
    const hits = filterSearchPreview(data, "xyzzy");
    expect(hits.favorites.length + hits.recipes.length + hits.ingredients.length).toBe(0);
  });
});
