import {
  Recipe,
  RecipeOverride,
  menuFactsBasis,
  applyRecipeOverrideIfAny,
} from "@etisk-mat/domain";
import { effectiveRecipeForAgent, type AgentApiPorts } from "@etisk-mat/agent-api";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { describe, expect, it } from "vitest";
import { ingredientIdentity } from "@/data/ingredient-id-bridge";
import { bridgeDbRecipes } from "./recipe-id-bridge";

/*
 * Agentene vurderer oppskriften slik agent-API-et leser den, og nettstedet viser vurderingen når grunnlaget er likt. Gir
 * de to veiene ulikt grunnlag, vises ingenting, og agentene får ikke vite det.
 */
const toUuid = createFixtureIdToUuidMapper();

const stored = Recipe.parse({
  id: toUuid("recipe-prove"),
  externalId: "recipe-prove",
  slug: "prove",
  title: "Prøve",
  servings: 2,
  // Den andre linjen har den eldre id-en fra eksempeldataene, som er samme råvare.
  ingredients: [
    {
      ingredientId: toUuid("ing-mvt-egg"),
      displayQuantity: 2,
      displayUnit: "stk",
      canonicalQuantity: 112,
      canonicalUnit: "g",
      note: "romtemperert",
    },
    {
      ingredientId: toUuid("ing-rapsolje"),
      displayQuantity: 1,
      displayUnit: "ts",
      canonicalQuantity: 5,
      canonicalUnit: "ml",
    },
  ],
  steps: ["Kok eggene i 8 minutter."],
  structuredSteps: [
    {
      id: "steg-1",
      kind: "cook",
      order: 1,
      text: "Kok eggene i 8 minutter.",
      timers: [{ label: "Koking", durationSeconds: 480 }],
    },
  ],
  source: {
    id: "kilde-prove",
    title: "Kilde",
    url: "https://example.com/prove",
    sourceType: "other",
    retrievedAt: "2027-01-01T00:00:00.000Z",
    confidence: 0.5,
  },
  status: "published",
  createdAt: "2027-01-01T00:00:00.000Z",
  updatedAt: "2027-01-01T00:00:00.000Z",
});

const override = RecipeOverride.parse({
  recipeId: "recipe-prove",
  updatedBy: "redaktor@example.no",
  ingredients: [
    {
      ingredientId: "ing-mvt-egg",
      displayQuantity: 3,
      displayUnit: "stk",
      canonicalQuantity: 168,
      canonicalUnit: "g",
      note: "kalde",
    },
  ],
});

const onSite = (overrides: RecipeOverride[]) =>
  applyRecipeOverrideIfAny(
    bridgeDbRecipes([stored], []).recipes[0]!,
    new Map(overrides.map((row) => [row.recipeId, row])),
  );
const forAgents = (overrides: RecipeOverride[]) =>
  effectiveRecipeForAgent(
    {
      ingredientIdentity,
      content: { listRecipeOverrides: async () => overrides },
    } as AgentApiPorts,
    stored,
  );

describe("grunnlaget for opplysningene om en rett", () => {
  it.each([
    ["uten redaktørendring", [], 112, "romtemperert"],
    ["med redaktørendring", [override], 168, "kalde"],
  ])("er likt på nettstedet og i agent-API-et %s", async (_name, overrides, quantity, note) => {
    const basis = menuFactsBasis(onSite(overrides));
    expect(menuFactsBasis(await forAgents(overrides))).toBe(basis);
    expect(basis).toContain("ing-mvt-egg");
    expect(basis.includes("ing-mvt-rapsolje")).toBe(overrides.length === 0);
    expect(basis).toContain(String(quantity));
    expect(basis).toContain(note);
  });
});
