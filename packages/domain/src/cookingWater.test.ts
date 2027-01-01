import { describe, expect, it } from "vitest";
import { withCookingWaterFromSteps } from "./cookingWater";
import { lineEdibleWeight, needsEdibleWeightDecision } from "./edibleWeight";
import { Recipe, withoutModelDecisions } from "./recipe";
import { ReviewResolution } from "./reviewIssue";
import { detectUncertainEdibleWeightReviewIssues } from "./reviewIssueDetection";
import { planReviewResolutions } from "./reviewResolutionPlan";

const TS = "2027-01-01T12:00:00Z";
const WATER = { canonicalName: "Vann", category: "annet" as const };

/** Oppskrift med én målt linje vann, og de andre ingrediensene etter navn. */
function recipeOf(foods: readonly string[], steps: readonly string[], water: object = {}): Recipe {
  return Recipe.parse({
    id: "recipe-test",
    title: "Test",
    slug: "test",
    servings: 4,
    categories: { meals: ["middag"], servingRoles: ["hovedrett"], dishTypes: ["gryterett"] },
    ingredients: [
      {
        ingredientId: "Vann",
        displayQuantity: 948,
        displayUnit: "ml",
        canonicalQuantity: 948,
        canonicalUnit: "ml",
        sourceLines: ["4 cups water"],
        ...water,
      },
      ...foods.map((ingredientId) => ({ ingredientId, unspecifiedQuantity: true })),
    ],
    steps,
    source: { id: "s", sourceType: "manual_entry", title: "Kilde", retrievedAt: TS },
    createdAt: TS,
    updatedAt: TS,
  });
}
const marked = (recipe: Recipe, sourceSteps: readonly string[] = []) =>
  withCookingWaterFromSteps(recipe, sourceSteps, (id) => id).ingredients[0]!;
const useIn = (foods: readonly string[], steps: readonly string[], source?: readonly string[]) =>
  marked(recipeOf(foods, steps), source).cookingWater?.use;

describe("kokevann som helles av (#1121)", () => {
  it.each<[string, string[], string[]]>([
    [
      "linseburgerne",
      ["Brune linser", "Gulrot"],
      [
        "Ha linsene i en stor kjele, og hell på vann så det står minst 5 cm over dem. Kok dem i 30–45 minutter.",
        "Hell linsene i en finmasket sil, og la dem renne av seg og bli kalde.",
        "Stek gulroten i smøret.",
      ],
    ],
    ["pasta", ["Spaghetti"], ["Kok opp vannet, og kok spaghettien i det. Hell av vannet."]],
    ["engelsk", ["Potatoes"], ["Boil the potatoes in the water until tender.", "Drain well."]],
    [
      "litt vann å spe med til slutt",
      ["Potet"],
      ["Kok potetene i vannet. Hell av vannet.", "Mos potetene, og spe med litt varmt vann."],
    ],
  ])("%s: vannet telles ikke", (_name, foods, steps) => {
    expect(useIn(foods, steps)).toBe("poured_off");
  });

  it.each<[string, string[], string[]]>([
    ["suppe", ["Gulrot"], ["Kok gulrøttene møre i vannet.", "Hell suppen over brødet."]],
    [
      "ris som trekker til seg vannet",
      ["Ris"],
      ["Skyll risen i en sil, og la den renne av.", "Kok risen i vannet til det er trukket inn."],
    ],
    [
      "bløtlegging før koking",
      ["Linser", "Byggryn"],
      [
        "Bløtlegg linser og byggryn over natten, og hell av vannet.",
        "Ha i linser, byggryn og vann, og kok til linsene er møre.",
      ],
    ],
    [
      "væsken av noe annet",
      ["Ris", "Laks"],
      ["Kok risen i vannet under lokk.", "Hell væsken av laksen, og legg den i en form."],
    ],
    ["fett", ["Løk"], ["Kok løken i vannet til det er borte.", "Stek løken, og hell av fettet."]],
    [
      "resten av vannet helles på",
      ["Erter"],
      ["Bløtlegg ertene i 950 ml av vannet.", "Hell resten av vannet over ertene, og kok dem."],
    ],
    [
      "vann til tining",
      ["Salmon", "Rice"],
      [
        "Fill the sink with warm water and let the salmon soak until thawed.",
        "Add the water to the rice and cook until absorbed.",
        "Open the salmon and drain off any liquids it contains.",
      ],
    ],
  ])("%s: vannet telles som før", (_name, foods, steps) => {
    expect(useIn(foods, steps)).toBeUndefined();
  });

  it.each<[string, string[], string[]]>([
    [
      "noe av vannet tas vare på",
      ["Pasta"],
      ["Kok pastaen i vannet. Ta vare på 1 dl av kokevannet, og hell av resten."],
    ],
    ["maten løftes opp", ["Egg"], ["Kok eggene i vannet.", "Ta eggene opp av vannet."]],
    ["kraften siles", ["Gulrot"], ["Kok gulrøttene i vannet.", "Sil kraften."]],
    [
      "vannet brukes to steder",
      ["Pasta", "Tomat"],
      ["Kok pastaen i vannet. Hell av vannet.", "Kok tomatene med vannet til en saus."],
    ],
    ["stegene sier ikke når vannet brukes", ["Linser"], ["Kok linsene møre. Hell av vannet."]],
  ])("%s: må avgjøres", (_name, foods, steps) => {
    expect(useIn(foods, steps)).toBe("unclear");
  });

  it("er uklart når kilden og våre steg sier forskjellige ting", () => {
    const kept = ["Kok linsene i vannet."];
    const drained = ["Cook the linser in the water.", "Drain the linser."];
    expect(useIn(["Linser"], kept, drained)).toBe("unclear");
    expect(useIn(["Linser"], [...kept, "Hell av vannet."], drained)).toBe("poured_off");
  });

  it("ser bare på delen av oppskriften vannet hører til (koshary)", () => {
    const steps = [
      "Legg linsene i vann over natten.",
      "Kok linsene møre i nytt vann. Hell av vannet.",
      "Rør sammen tomatpuré og vann, og la sausen koke.",
    ];
    const recipe = recipeOf(["Linser", "Tomatpuré"], steps, { section: "Tomatsaus" });
    const ingredients = recipe.ingredients.map((line) =>
      line.ingredientId === "Tomatpuré" ? { ...line, section: "Tomatsaus" } : line,
    );
    expect(marked({ ...recipe, ingredients }).cookingWater).toBeUndefined();
  });

  it("regner vannet ut på nytt, men beholder en avgjørelse", () => {
    const steps = ["Kok linsene i vannet.", "Hell av vannet."];
    const old = { cookingWater: { use: "unclear" } };
    expect(marked(recipeOf(["Linser"], ["Kok linsene i vannet."], old)).cookingWater).toBe(
      undefined,
    );
    const decided = { cookingWater: { use: "stays", decided: true } };
    expect(marked(recipeOf(["Linser"], steps, decided)).cookingWater).toEqual(decided.cookingWater);
  });

  it("lar ikke en modell bestemme", () => {
    const recipe = recipeOf([], ["Server."], { cookingWater: { use: "poured_off" } });
    expect(withoutModelDecisions(recipe).ingredients[0]!.cookingWater).toBeUndefined();
  });

  it("blir én sak når det er uklart, og svaret beholdes når stegene leses på nytt", () => {
    const steps = ["Kok linsene møre. Hell av vannet."];
    const recipe = withCookingWaterFromSteps(recipeOf(["Linser"], steps), [], (id) => id);
    const detect = (input: Recipe) =>
      detectUncertainEdibleWeightReviewIssues("kandidat", input, new Map([["Vann", WATER]]), TS);
    const [issue] = detect(recipe);
    expect(issue).toMatchObject({ kind: "uncertain_edible_weight", severity: "blocker" });
    expect(issue!.explanation).toContain("uklart om vannet helles av");
    const resolution = ReviewResolution.parse({
      id: "res-1",
      issueId: issue!.id,
      action: "set_edible_weight",
      structuredPayload: { cookingWater: "poured_off", line: { ingredientId: "Vann" } },
      createdAt: TS,
      updatedAt: TS,
    });
    const plan = planReviewResolutions(recipe, [issue!], [resolution], TS);
    expect(plan.outcomes).toMatchObject([{ applied: true }]);
    const again = withCookingWaterFromSteps(plan.recipe, steps, (id) => id);
    expect(again.ingredients[0]!.cookingWater).toEqual({ use: "poured_off", decided: true });
    expect(detect(again)).toEqual([]);
  });

  it("stopper bare når det er uklart", () => {
    const line = (cookingWater: object) =>
      recipeOf([], ["Server."], { cookingWater }).ingredients[0]!;
    const poured = line({ use: "poured_off" });
    const unclear = line({ use: "unclear" });
    const stays = line({ use: "stays", decided: true });
    expect([poured, unclear, stays].map((item) => needsEdibleWeightDecision(item, WATER))).toEqual([
      false,
      true,
      false,
    ]);
    expect([poured, unclear, stays].map((item) => lineEdibleWeight(item, undefined))).toEqual([
      { basis: "gross", fraction: 0 },
      { basis: "gross" },
      { basis: "edible" },
    ]);
  });
});
