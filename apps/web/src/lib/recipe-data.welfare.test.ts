import { isAnimalCategory, isWelfareRelevant, Recipe } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { describe, expect, it } from "vitest";
import { pipelineRecipeView } from "./recipe-data";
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

describe("animalske varer utenfor de animalske kategoriene (#714)", () => {
  // En fast oppskrift, ikke korpuset: agentene endrer oppskriftene, og det skal ikke gjøre testen rød.
  const viewWith = (extraIngredientId: string) =>
    pipelineRecipeView(
      Recipe.parse({
        id: "recipe-kostmerketest",
        slug: "kostmerketest",
        title: "Tomat med noe attåt",
        servings: 4,
        ingredients: ["ing-mvt-tomat", extraIngredientId].map((ingredientId) => ({
          ingredientId,
          displayQuantity: 100,
          displayUnit: "g",
          canonicalQuantity: 100,
          canonicalUnit: "g",
        })),
        steps: ["Bland alt."],
        source: {
          id: "srcmeta-kostmerketest",
          sourceRecordId: "src-kostmerketest",
          sourceType: "manual_entry",
          title: "Testoppskrift",
          retrievedAt: "2026-12-26T00:00:00.000Z",
          retrievalMethod: "manual",
          reliabilityTier: "medium",
        },
        status: "draft",
        createdAt: "2026-12-26T00:00:00.000Z",
        updatedAt: "2026-12-26T00:00:00.000Z",
      }),
    );
  const labels = (view: ReturnType<typeof viewWith>) => view.dietChips.map((chip) => chip.label);

  it.each(["ing-mvt-majones", "ing-mvt-honning"])(
    "%s gir vegetarisk, uten skår for dyrevelferd og etikk",
    (ingredientId) => {
      const view = viewWith(ingredientId);
      expect(labels(view)).toEqual(["Vegetarisk"]);
      expect(view.dietCondition).toBeNull();
      const dims = new Set(view.scores.map((score) => score.dimension));
      expect(dims.has("welfare")).toBe(false);
      expect(dims.has("ethics")).toBe(false);
      expect(dims.has("health")).toBe(true);
    },
  );

  it("loff gir vegetarisk med forbehold, og dyrevelferd 100 uten å kalle retten plantebasert", () => {
    const view = viewWith("ing-mvt-loff");
    expect(labels(view)).toEqual(["Vegetarisk"]);
    expect(view.dietCondition).toBe("Vegansk hvis loff er uten melk og egg");
    expect(view.scores.find((score) => score.dimension === "welfare")?.value).toBe(100);
    expect(JSON.stringify(view.scores)).not.toMatch(/helt plantebasert rett(?! får)/i);
  });

  it("bare planter gir vegansk uten forbehold", () => {
    const view = viewWith("ing-mvt-gulrot");
    expect(labels(view)).toEqual(["Vegansk"]);
    expect(view.dietCondition).toBeNull();
  });

  // Den innebygde katalogen er gått gjennom for hånd 26.12.2026. Slår testen ut, er en ny vare kommet
  // til: kontrollér at den faktisk er animalsk, og oppdater lista.
  it("honning og majones er de eneste animalske varene i andre kategorier i den innebygde katalogen", () => {
    const outside = matvaretabellenImport.ingredients
      .filter((ingredient) => !isAnimalCategory(ingredient.category))
      .filter(isWelfareRelevant)
      .map((ingredient) => ingredient.id);
    expect(outside.sort()).toEqual(["ing-mvt-honning", "ing-mvt-majones"]);
  });
});
