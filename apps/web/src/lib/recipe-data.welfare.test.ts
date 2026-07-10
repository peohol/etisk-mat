import { describe, expect, it } from "vitest";
import { recipeViewBySlug } from "./recipe-data.fixtures";

/**
 * Regresjonsvakt for at web-visningen mater DYREVELFERDSBEVIS inn i den live skåre-reberegningen
 * (pipelineRecipeView). Uten den koblingen fikk animalske oppskrifter aldri velferds-/etikkskår i
 * appen – de viste «Ikke vurdert» – selv om pipelinen beregnet dem.
 *
 * Etter ADR 0175 (kalorivektet velferd + felles etikk) gjelder en STRENGERE sammenlignbarhetsregel:
 * en animalsk rett får bare en endelig velferds-/etikkskår når ALLE substansielle animalske ingredienser
 * har en gyldig velferdsvurdering. `eggerøre` (egg → verpehøne, melk → melkeku) er fullt klassifisert og
 * dekker plumbing-tilfellet; `lasagne` inneholder parmesan (utenlandsk meieri UTEN norsk velferdsrubrikk,
 * bevisst utelatt) og skal derfor ærlig vises som «Ikke vurdert» på velferd/etikk.
 */
describe("web-skårvisning: velferdsbevis er koblet inn (animalsk oppskrift)", () => {
  it("eggerøre (fullt klassifisert) får både dyrevelferd OG etikk i den reberegnede visningen", () => {
    const view = recipeViewBySlug("eggerore");
    expect(view).toBeDefined();
    const dims = new Map(view!.scores.map((s) => [s.dimension, s]));
    // En animalsk rett SKAL ha velferd når velferdsbeviset er koblet inn (og alle animalske dekket).
    expect(dims.has("welfare")).toBe(true);
    // Etikk avhenger av delskårene; den skal være til stede (ikke droppet på 0-confidence).
    expect(dims.has("ethics")).toBe(true);
    expect(dims.get("welfare")!.value).toBeGreaterThan(0);
    expect(dims.get("welfare")!.value).toBeLessThan(100); // faktisk animalsk (ikke plante-100)
    expect(dims.get("ethics")!.value).toBeGreaterThan(0);
    expect(dims.get("welfare")!.formulaVersion).toBe("welfare-recipe@2.0.0");
    expect(dims.get("ethics")!.formulaVersion).toBe("ethics-recipe@2.0.0");
  });

  it("lasagne (med utenlandsk parmesan uten velferdsrubrikk) vises ærlig som «Ikke vurdert» (ADR 0175)", () => {
    const view = recipeViewBySlug("lasagne");
    expect(view).toBeDefined();
    const dims = new Set(view!.scores.map((s) => s.dimension));
    // Strengt sammenlignbarhetskrav: én animalsk ingrediens uten velferdsdata ⇒ ingen endelig velferds-/
    // etikkskår (aldri en delvis skår over bare NOEN animalske ingredienser). Retten vises fortsatt.
    expect(dims.has("welfare")).toBe(false);
    expect(dims.has("ethics")).toBe(false);
    // Helse/miljø er upåvirket og vises som normalt.
    expect(dims.has("health")).toBe(true);
    expect(dims.has("environment")).toBe(true);
  });
});
