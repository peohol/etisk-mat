import { describe, expect, it } from "vitest";
import {
  appliedSuggestionKey,
  resolveAgentSuggestions,
  type AgentSuggestionEntry,
  type DisplayRecipeLines,
} from "./agent-substitution-suggestions";

const ENTRIES: AgentSuggestionEntry[] = [
  {
    key: "recipe-eggerore",
    recipeId: "recipe-eggerore",
    recipeTitle: "Eggerøre",
    provenanceRunId: "run-1",
    suggestions: [
      {
        recipeIngredientPosition: 0,
        alternatives: [{ ingredientId: "ing-mvt-olivenolje", ratio: 1 }],
        rationale: "for en plantebasert variant",
        confidence: 0.8,
      },
      // Posisjon utenfor den viste oppskriften → ikke godkjennbar.
      {
        recipeIngredientPosition: 9,
        alternatives: [{ ingredientId: "ing-mvt-rapsolje" }],
        confidence: 0.5,
      },
    ],
  },
  // Oppskrift som ikke vises → ikke godkjennbar.
  {
    key: "recipe-ukjent",
    recipeId: "recipe-ukjent",
    recipeTitle: "Ukjent",
    provenanceRunId: "run-2",
    suggestions: [
      { recipeIngredientPosition: 0, alternatives: [{ ingredientId: "ing-mvt-smor" }], confidence: 0.6 },
    ],
  },
];

const RECIPES = new Map<string, DisplayRecipeLines>([
  ["recipe-eggerore", { lineNames: ["smør", "egg"] }],
]);
const NAMES = new Map<string, string>([
  ["ing-mvt-olivenolje", "Olivenolje"],
  ["ing-mvt-rapsolje", "Rapsolje"],
  ["ing-mvt-smor", "Smør"],
]);

describe("resolveAgentSuggestions", () => {
  it("løser linjenavn + alternativ-navn og flagger gyldighet", () => {
    const resolved = resolveAgentSuggestions(ENTRIES, RECIPES, NAMES);
    expect(resolved).toHaveLength(3);

    const valid = resolved.find((s) => s.recipeId === "recipe-eggerore" && s.position === 0)!;
    expect(valid.valid).toBe(true);
    expect(valid.lineName).toBe("smør");
    expect(valid.alternatives[0]).toMatchObject({ name: "Olivenolje", ratio: 1 });
    expect(valid.rationale).toBe("for en plantebasert variant");

    // Posisjon utenfor oppskriften → ugyldig (ingen lineName).
    const badPosition = resolved.find((s) => s.position === 9)!;
    expect(badPosition.valid).toBe(false);
    expect(badPosition.lineName).toBeNull();

    // Oppskrift som ikke vises → ugyldig.
    const unknownRecipe = resolved.find((s) => s.recipeId === "recipe-ukjent")!;
    expect(unknownRecipe.valid).toBe(false);

    // Uten appliedKeys er ingenting markert som allerede lagt til.
    expect(valid.alreadyApplied).toBe(false);
  });

  it("markerer allerede lagrede forslag (samme kjøring + linje) som alreadyApplied", () => {
    const applied = new Set([appliedSuggestionKey("recipe-eggerore", 0, "run-1")]);
    const resolved = resolveAgentSuggestions(ENTRIES, RECIPES, NAMES, applied);
    const target = resolved.find((s) => s.recipeId === "recipe-eggerore" && s.position === 0)!;
    expect(target.alreadyApplied).toBe(true);
  });
});
