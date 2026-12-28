import { describe, expect, it } from "vitest";
import { closedGapIngredientIds, gapDimensionKey } from "./ingredientGap";

describe("closedGapIngredientIds", () => {
  it("gir bare ingrediensene som er avklart for det området", () => {
    const closed = new Set([
      gapDimensionKey("ing-sukkerkulor", "nutrition"),
      gapDimensionKey("ing-oregano", "environment"),
      gapDimensionKey("ing-vann", "environment"),
      gapDimensionKey("ing-vann", "price"),
    ]);
    expect([...closedGapIngredientIds(closed, "nutrition")]).toEqual(["ing-sukkerkulor"]);
    expect([...closedGapIngredientIds(closed, "environment")]).toEqual(["ing-oregano", "ing-vann"]);
    expect([...closedGapIngredientIds(closed, "price")]).toEqual(["ing-vann"]);
    expect([...closedGapIngredientIds(closed, "welfare")]).toEqual([]);
  });
});
