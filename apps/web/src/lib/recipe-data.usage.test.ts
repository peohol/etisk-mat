import { describe, expect, it } from "vitest";
import { recipesUsingIngredient, selectRecipesUsingIngredient } from "./recipe-data";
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

describe("recipesUsingIngredient – indeks bygd fra passede visninger (override-bevisst, ADR 0132)", () => {
  it("lister en oppskrift for en ingrediens et overlegg LA TIL (ikke i et statisk indeks)", () => {
    // Et overlegg la til «egg» i r1; visningen som sendes inn bærer den oppdaterte lista.
    const views = [view("r1", ["melk", "egg"])];
    expect(recipesUsingIngredient("egg", views).map((v) => v.id)).toEqual(["r1"]);
  });

  it("lister IKKE en oppskrift for en ingrediens et overlegg FJERNET", () => {
    // Overlegget fjernet «melk» fra r1; den oppdaterte visningen har den ikke lenger.
    const views = [view("r1", ["egg"])];
    expect(recipesUsingIngredient("melk", views)).toEqual([]);
  });
});
