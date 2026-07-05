import { describe, expect, it } from "vitest";
import {
  defaultFoodCategories,
  groupByFoodCategory,
  indexCategoryPlacements,
  resolveIngredientCategoryId,
  type FoodCategory,
} from "./foodCategory";
import type { IngredientCategory } from "./ingredient";

/** Minimal ingrediens-lignende for gruppering/oppløsning (kun id + semantisk kategori brukes). */
interface Item {
  id: string;
  category: IngredientCategory;
  name: string;
}

const CATEGORIES: FoodCategory[] = [
  { id: "cat-korn", name: "Korn", sortOrder: 0, semanticKey: "korn", isProtected: false },
  { id: "cat-frukt", name: "Frukt", sortOrder: 1, semanticKey: "frukt", isProtected: false },
  { id: "cat-snacks", name: "Snacks", sortOrder: 2, isProtected: false },
  { id: "cat-annet", name: "Annet", sortOrder: 3, semanticKey: "annet", isProtected: true },
];

describe("defaultFoodCategories", () => {
  it("utleder ett kart per enum-verdi, med «Annet» som eneste beskyttede", () => {
    const defaults = defaultFoodCategories();
    expect(defaults).toHaveLength(14);
    expect(defaults.every((c, i) => c.sortOrder === i)).toBe(true);
    expect(defaults.filter((c) => c.isProtected)).toEqual([
      expect.objectContaining({ id: "annet", name: "Annet", isProtected: true }),
    ]);
    // Hver standardkategori har semanticKey = id (fallback-id-en er lik grovkategorien).
    expect(defaults.every((c) => c.semanticKey === c.id)).toBe(true);
  });
});

describe("resolveIngredientCategoryId", () => {
  const placements = indexCategoryPlacements([
    { ingredientId: "ing-chips", foodCategoryId: "cat-snacks" },
    { ingredientId: "ing-ghost", foodCategoryId: "cat-slettet" }, // peker på en kategori som ikke finnes
  ]);

  it("bruker eksplisitt plassering når kategorien finnes", () => {
    const item = { id: "ing-chips", category: "korn" } as const;
    expect(resolveIngredientCategoryId(item, placements, CATEGORIES)).toBe("cat-snacks");
  });

  it("faller til standardplassering (semanticKey) uten eksplisitt plassering", () => {
    const item = { id: "ing-havre", category: "korn" } as const;
    expect(resolveIngredientCategoryId(item, placements, CATEGORIES)).toBe("cat-korn");
  });

  it("faller til «Annet» når eksplisitt plassering peker på en slettet kategori", () => {
    const item = { id: "ing-ghost", category: "frukt" } as const;
    // Eksplisitt plassering ignoreres (kategorien finnes ikke) → standardplassering «frukt».
    expect(resolveIngredientCategoryId(item, placements, CATEGORIES)).toBe("cat-frukt");
  });

  it("faller til «Annet» når ingen kategori matcher den semantiske grovkategorien", () => {
    const item = { id: "ing-salt", category: "krydder_urter" } as const;
    expect(resolveIngredientCategoryId(item, placements, CATEGORIES)).toBe("cat-annet");
  });
});

describe("groupByFoodCategory", () => {
  const items: Item[] = [
    { id: "ing-havre", category: "korn", name: "Havregryn" },
    { id: "ing-bygg", category: "korn", name: "Bygg" },
    { id: "ing-eple", category: "frukt", name: "Eple" },
    { id: "ing-chips", category: "korn", name: "Potetgull" }, // flyttet til Snacks via plassering
    { id: "ing-salt", category: "krydder_urter", name: "Salt" }, // ingen matchende kategori → Annet
  ];
  const placements = indexCategoryPlacements([
    { ingredientId: "ing-chips", foodCategoryId: "cat-snacks" },
  ]);

  const groups = groupByFoodCategory(
    items,
    (i) => i.id,
    (i) => i.category,
    placements,
    CATEGORIES,
    (a, b) => a.name.localeCompare(b.name, "nb"),
  );

  it("grupperer i kategorienes rekkefølge, inkludert tomme kategorier", () => {
    expect(groups.map((g) => g.category.id)).toEqual([
      "cat-korn",
      "cat-frukt",
      "cat-snacks",
      "cat-annet",
    ]);
  });

  it("sorterer innad i hver kategori (alfabetisk), ikke innsettingsrekkefølge", () => {
    const korn = groups.find((g) => g.category.id === "cat-korn");
    expect(korn?.items.map((i) => i.name)).toEqual(["Bygg", "Havregryn"]);
  });

  it("respekterer eksplisitt plassering og «Annet»-fallback", () => {
    const byId = new Map(groups.map((g) => [g.category.id, g.items.map((i) => i.name)]));
    expect(byId.get("cat-snacks")).toEqual(["Potetgull"]);
    expect(byId.get("cat-annet")).toEqual(["Salt"]);
  });
});
