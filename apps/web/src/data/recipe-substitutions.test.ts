import { describe, expect, it } from "vitest";
import {
  exampleSubstitutions,
  resolveLineSubstitutions,
  substitutionsByRecipeId,
  withLineSubstitutions,
  type LineSubstitutionView,
} from "./recipe-substitutions";

describe("eksempel-substitusjoner", () => {
  it("parser som gyldige IngredientSubstitution og er merket eksempeldata (ikke publisert)", () => {
    expect(exampleSubstitutions.length).toBeGreaterThan(0);
    for (const substitution of exampleSubstitutions) {
      expect(substitution.isExampleData).toBe(true);
      expect(substitution.status).not.toBe("published");
      expect(substitution.alternatives.length).toBeGreaterThan(0);
    }
  });

  it("grupperer per oppskrift-id", () => {
    expect(substitutionsByRecipeId.get("recipe-eggerore")).toHaveLength(1);
    expect(substitutionsByRecipeId.get("recipe-rod-linsegryte")).toHaveLength(1);
    expect(substitutionsByRecipeId.has("recipe-finnes-ikke")).toBe(false);
  });
});

describe("resolveLineSubstitutions", () => {
  const names: Record<string, string> = {
    "ing-mvt-olivenolje": "Olivenolje",
    "ing-mvt-rapsolje": "Rapsolje",
  };
  const resolveName = (id: string) => names[id] ?? id;

  it("nøkler på linjeposisjon og slår opp alternativnavn", () => {
    const byLine = resolveLineSubstitutions(
      substitutionsByRecipeId.get("recipe-eggerore") ?? [],
      resolveName,
    );
    const line = byLine.get(2);
    expect(line).toBeDefined();
    expect(line?.alternatives.map((a) => a.name)).toEqual(["Olivenolje", "Rapsolje"]);
    expect(line?.rationale).toBeDefined();
    expect(line?.isExampleData).toBe(true);
  });

  it("faller tilbake til id-en når navnet er ukjent", () => {
    const byLine = resolveLineSubstitutions(
      substitutionsByRecipeId.get("recipe-rod-linsegryte") ?? [],
      (id) => id,
    );
    expect(byLine.get(3)?.alternatives[0]?.name).toBe("ing-mvt-olivenolje");
  });

  it("slår sammen flere substitusjoner på samme linje (alternativene konkateneres)", () => {
    const base = exampleSubstitutions[0]!;
    const merged = resolveLineSubstitutions(
      [
        { ...base, recipeIngredientPosition: 0, alternatives: [{ ingredientId: "ing-a" }] },
        { ...base, recipeIngredientPosition: 0, alternatives: [{ ingredientId: "ing-b" }] },
      ],
      (id) => id,
    );
    expect(merged.get(0)?.alternatives.map((a) => a.ingredientId)).toEqual(["ing-a", "ing-b"]);
  });

  it("gir tom map for en oppskrift uten substitusjoner", () => {
    expect(resolveLineSubstitutions([], (id) => id).size).toBe(0);
  });
});

describe("withLineSubstitutions", () => {
  const live: LineSubstitutionView = {
    alternatives: [{ ingredientId: "ing-x", name: "X" }],
    isExampleData: false,
  };

  it("setter live-substitusjon på riktig linjeposisjon og fjerner eksempel på de andre", () => {
    const lines = [
      { name: "a", substitutions: { alternatives: [], isExampleData: true } },
      { name: "b" },
      { name: "c", substitutions: { alternatives: [], isExampleData: true } },
    ];
    const result = withLineSubstitutions(lines, new Map([[1, live]]));
    // Linje 1 får live; linje 0 og 2 mister eksempelet (DB vinner for hele oppskriften).
    expect(result[1]?.substitutions).toEqual(live);
    expect(result[0]?.substitutions).toBeUndefined();
    expect(result[2]?.substitutions).toBeUndefined();
    // Øvrige felter bevart.
    expect(result[0]?.name).toBe("a");
  });

  it("fjerner alle eksempel-substitusjoner når live-mappen er tom", () => {
    const lines = [{ name: "a", substitutions: { alternatives: [], isExampleData: true } }];
    const result = withLineSubstitutions(lines, new Map());
    expect(result[0]?.substitutions).toBeUndefined();
  });
});
