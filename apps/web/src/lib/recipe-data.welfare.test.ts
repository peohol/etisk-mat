import { isAnimalCategory, isWelfareRelevant, Recipe } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { describe, expect, it } from "vitest";
import { pipelineRecipeView } from "./recipe-data";
import { lasagneView, recipeViewBySlug } from "./recipe-data.fixtures";

/**
 * Regresjonsvakt for at web-visningen mater DYREVELFERDSBEVIS inn i den live skåre-reberegningen
 * (pipelineRecipeView). Uten den koblingen fikk animalske oppskrifter aldri velferds-/etikkskår i
 * appen – de viste «Ikke vurdert» – selv om pipelinen beregnet dem.
 *
 * `eggerøre` (egg → verpehøne, melk → melkeku) er fullt klassifisert og dekker plumbing-tilfellet;
 * `lasagne` inneholder parmesan uten norsk velferdsrubrikk og får derfor lånt skår med merknad (#756).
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
    expect(dims.get("welfare")!.formulaVersion).toBe("welfare-recipe@2.1.0");
    expect(dims.get("ethics")!.formulaVersion).toBe("ethics-recipe@2.0.0");
  });

  it("lasagne (med parmesan uten velferdsdata) får skår, og merknaden står på begge skårene (#756)", () => {
    const view = lasagneView;
    expect(view.welfareGapIngredientIds).toEqual(["ing-mvt-parmesan"]);
    const notices = view.scores.flatMap((s) =>
      s.explanation.notices ? [[s.dimension, s.explanation.notices] as const] : [],
    );
    expect(notices.map(([dimension]) => dimension)).toEqual(["welfare", "ethics"]);
    expect(notices[0]![1].join(" ")).toMatch(/parmesan/i);
    expect(notices[1]![1]).toEqual(notices[0]![1]);
  });
});

describe("animalske varer utenfor de animalske kategoriene (#714)", () => {
  // En fast oppskrift, ikke korpuset: agentene endrer oppskriftene, og det skal ikke gjøre testen rød.
  const viewWith = (extraIngredientId: string, tomatoGrams = 100, extraGrams = 100) =>
    pipelineRecipeView(
      Recipe.parse({
        id: "recipe-kostmerketest",
        slug: "kostmerketest",
        title: "Tomat med noe attåt",
        servings: 4,
        ingredients: (
          [
            ["ing-mvt-tomat", tomatoGrams],
            [extraIngredientId, extraGrams],
          ] as const
        ).map(([ingredientId, grams]) => ({
          ingredientId,
          displayQuantity: grams,
          displayUnit: "g",
          canonicalQuantity: grams,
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

  it("honning gir vegetarisk, og skåren er lånt fra egg og melk", () => {
    const view = viewWith("ing-mvt-honning");
    expect(labels(view)).toEqual(["Vegetarisk"]);
    expect(view.dietCondition).toBeNull();
    expect(view.welfareGapIngredientIds).toEqual(["ing-mvt-honning"]);
    const welfare = view.scores.find((score) => score.dimension === "welfare");
    expect(welfare?.explanation.notices).toEqual([
      "Vi mangler data om dyrevelferd for honning. Skåren er lånt fra egg og melk.",
    ]);
  });

  it("majones gir vegetarisk, og bare eggeplommen teller", () => {
    const view = viewWith("ing-mvt-majones");
    expect(labels(view)).toEqual(["Vegetarisk"]);
    expect(view.welfareGapIngredientIds).toEqual([]);
    const welfare = view.scores.find((score) => score.dimension === "welfare");
    expect(welfare?.explanation.notices).toEqual([
      "Bare eggeplommen i majonesen teller som animalsk.",
    ]);
    // Hele majonesen som egg ville gitt rundt 63: nesten alle kaloriene i retten er majones.
    expect(welfare?.value).toBeGreaterThan(98);
    expect(welfare?.value).toBeLessThan(100);
  });

  it("en rett som regnes uten honningen, kalles verken vegansk eller plantebasert", () => {
    const view = viewWith("ing-mvt-honning", 1000, 1);
    const welfare = view.scores.find((score) => score.dimension === "welfare");
    expect(welfare?.value).toBe(100);
    expect(welfare?.explanation.notices).toEqual([
      "Skåren kan være litt for høy. Honning er ikke regnet med, fordi vi mangler data om dyrevelferd.",
    ]);
    expect(labels(view)).toEqual(["Vegetarisk"]);
    expect(JSON.stringify(view.scores)).not.toMatch(/helt plantebasert rett(?! får)/i);
  });

  it("loff gir vegetarisk med forbehold, og dyrevelferd 100 uten å kalle retten plantebasert", () => {
    const view = viewWith("ing-mvt-loff");
    expect(labels(view)).toEqual(["Vegetarisk"]);
    expect(view.dietCondition).toBe("Vegansk hvis loff er uten melk og egg");
    expect(view.scores.find((score) => score.dimension === "welfare")?.value).toBe(100);
    expect(JSON.stringify(view.scores)).not.toMatch(/helt plantebasert rett(?! får)/i);
  });

  it("parmesan gir forbehold om løpe i stedet for merket, og dyrevelferden regnes som for annen ost (#880)", () => {
    const view = viewWith("ing-mvt-parmesan");
    expect(labels(view)).toEqual([]);
    expect(view.diet).toBeNull();
    expect(view.dietCondition).toBe("Vegetarisk hvis parmesan er uten animalsk løpe");
    expect(view.scores.find((score) => score.dimension === "welfare")?.value).toBeLessThan(100);
    expect(labels(viewWith("ing-mvt-gulost"))).toEqual(["Vegetarisk"]);
  });

  it("bare planter gir vegansk uten forbehold", () => {
    const view = viewWith("ing-mvt-gulrot");
    expect(labels(view)).toEqual(["Vegansk"]);
    expect(view.dietCondition).toBeNull();
  });

  // Katalogen er gått gjennom for hånd. Slår testen ut, er en ny vare kommet til: kontrollér at den faktisk er
  // animalsk, og før den opp her. Worcestersaus inneholder ansjos, og ghee er klaret smør.
  const REVIEWED = ["ing-mvt-ghee", "ing-mvt-honning", "ing-mvt-majones", "ing-mvt-worcestersaus"];

  it("alle animalske varer i andre kategorier i den innebygde katalogen er gjennomgått", () => {
    const outside = matvaretabellenImport.ingredients
      .filter((ingredient) => !isAnimalCategory(ingredient.category))
      .filter(isWelfareRelevant)
      .map((ingredient) => ingredient.id);
    expect(outside.filter((id) => !REVIEWED.includes(id))).toEqual([]);
    expect(outside).toEqual(expect.arrayContaining(["ing-mvt-honning", "ing-mvt-majones"]));
  });
});
