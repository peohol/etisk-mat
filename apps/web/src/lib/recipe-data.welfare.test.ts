import { describe, expect, it } from "vitest";
import { recipeViewBySlug } from "./recipe-data.fixtures";

/**
 * Regresjonsvakt for at web-visningen mater DYREVELFERDSBEVIS inn i den live skåre-reberegningen
 * (pipelineRecipeView). Uten den koblingen fikk animalske oppskrifter aldri velferds-/etikkskår i
 * appen – de viste «Ikke vurdert» – selv om pipelinen beregnet dem. Lasagnen (meieri/kjøtt) er den
 * publiserte animalske oppskriften som dekker tilfellet.
 */
describe("web-skårvisning: velferdsbevis er koblet inn (animalsk oppskrift)", () => {
  it("lasagnen får både dyrevelferd OG etikk i den reberegnede visningen", () => {
    const view = recipeViewBySlug("lasagne");
    expect(view).toBeDefined();
    const dims = new Map(view!.scores.map((s) => [s.dimension, s]));
    // Plantebaserte retter har ikke velferd; en animalsk rett SKAL ha den når beviset er koblet inn.
    expect(dims.has("welfare")).toBe(true);
    // Etikk avhenger av delskårene; den skal være til stede (ikke droppet på 0-confidence).
    expect(dims.has("ethics")).toBe(true);
    expect(dims.get("welfare")!.value).toBeGreaterThan(0);
    expect(dims.get("ethics")!.value).toBeGreaterThan(0);
  });
});
