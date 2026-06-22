import { describe, expect, it } from "vitest";
import { selectRecipesUsingIngredient } from "./recipe-data";
import type { RecipeView } from "./recipe-data";

/** Minimal RecipeView for testen – kun id + ingredienslinjer er relevant her. */
function view(id: string, ingredientIds: string[]): RecipeView {
  return {
    id,
    ingredients: ingredientIds.map((ingredientId) => ({ ingredientId })),
  } as unknown as RecipeView;
}

describe("selectRecipesUsingIngredient", () => {
  const embeddedIds = new Set(["r1"]);
  // Den innbakte r1 bruker melk (ikke mel) – mel→r1 finnes bevisst IKKE i indeksen.
  const embeddedIndex = new Map<string, ReadonlySet<string>>([["melk", new Set(["r1"])]]);

  it("matcher innbakt oppskrift via indeksen", () => {
    const views = [view("r1", ["melk"])];
    expect(selectRecipesUsingIngredient("melk", views, embeddedIds, embeddedIndex)).toHaveLength(1);
  });

  it("tilskriver ALDRI en innbakt oppskrift en forkastet kandidats ingrediens (Codex P2)", () => {
    // En forkastet reviewable-kandidat hadde id «r1» og brukte mel; merge beholdt den innbakte r1
    // (som bruker melk, ikke mel). views inneholder altså den innbakte r1.
    const views = [view("r1", ["melk"])];
    expect(selectRecipesUsingIngredient("mel", views, embeddedIds, embeddedIndex)).toEqual([]);
  });

  it("matcher godkjent reviewable (ikke-innbakt id) mot dens egne linjer", () => {
    const views = [view("r1", ["melk"]), view("cand-2", ["mel"])];
    const result = selectRecipesUsingIngredient("mel", views, embeddedIds, embeddedIndex);
    expect(result.map((v) => v.id)).toEqual(["cand-2"]);
  });
});
