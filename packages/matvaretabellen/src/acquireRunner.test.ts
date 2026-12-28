import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { ApiFood } from "./api";
import { runNutritionAcquire } from "./acquireRunner";

/** Minimal gyldig ApiFood (konstituenter trengs ikke i dry-run – buildAcquiredRow hoppes over). */
function food(foodId: string, foodGroupId: string, foodName: string): ApiFood {
  return {
    foodId,
    foodGroupId,
    foodName,
    energy: { sourceId: "S1", quantity: 100, unit: "kJ" },
    calories: { sourceId: "S1", quantity: 24, unit: "kcal" },
    constituents: [],
  };
}

describe("runNutritionAcquire – slug-kollisjon og disambiguering (ADR 0153, Fase A-funn #5)", () => {
  let fixturesDir: string;

  beforeEach(async () => {
    fixturesDir = await mkdtemp(path.join(tmpdir(), "acq-runner-"));
  });

  it("disambiguerer med variant-segmentet når basisnavn-sluggen kolliderer (cayenne ↔ pepper)", async () => {
    // «Pepper, svart» eier allerede slug «pepper» (som i det ekte korpuset, INGREDIENT_SELECTION).
    await writeFile(
      path.join(fixturesDir, "acquired-selection.json"),
      `${JSON.stringify([
        {
          foodId: "06.160",
          ingredientId: "ing-mvt-pepper",
          slug: "pepper",
          canonicalName: "Pepper",
          category: "krydder_urter",
          rationale: "test",
        },
      ])}\n`,
    );
    const result = await runNutritionAcquire({
      foods: [food("06.165", "06.2", "Pepper, cayenne, rød")],
      foodId: "06.165",
      category: "krydder_urter",
      dryRun: true,
      fixturesDir,
    });
    expect(result.status).toBe("acquired");
    expect(result.ingredientId).toBe("ing-mvt-pepper-cayenne");
  });

  it("rapporterer fortsatt kollisjon når også det disambiguerte navnet er tatt", async () => {
    await writeFile(
      path.join(fixturesDir, "acquired-selection.json"),
      `${JSON.stringify([
        {
          foodId: "06.160",
          ingredientId: "ing-mvt-pepper",
          slug: "pepper",
          canonicalName: "Pepper",
          category: "krydder_urter",
          rationale: "test",
        },
        {
          foodId: "06.166",
          ingredientId: "ing-mvt-pepper-cayenne",
          slug: "pepper-cayenne",
          canonicalName: "Pepper, cayenne",
          category: "krydder_urter",
          rationale: "test",
        },
      ])}\n`,
    );
    const result = await runNutritionAcquire({
      foods: [food("06.165", "06.2", "Pepper, cayenne, rød")],
      foodId: "06.165",
      category: "krydder_urter",
      dryRun: true,
      fixturesDir,
    });
    expect(result.status).toBe("collision");
  });

  it("disambiguerer IKKE tilstands-/opprinnelses-varianter (Codex P2: «Gulrot, importert, rå»)", async () => {
    // ing-mvt-gulrot representerer det reviewede gulrot-valget; en annen Matvaretabellen-variant av
    // samme basisvare skal til review (collision), ikke bli en egen ing-mvt-gulrot-importert.
    await writeFile(
      path.join(fixturesDir, "acquired-selection.json"),
      `${JSON.stringify([
        {
          foodId: "06.036",
          ingredientId: "ing-mvt-gulrot",
          slug: "gulrot",
          canonicalName: "Gulrot",
          category: "grønnsak",
          rationale: "test",
        },
      ])}\n`,
    );
    const result = await runNutritionAcquire({
      foods: [food("06.037", "06.1", "Gulrot, importert, rå")],
      foodId: "06.037",
      category: "grønnsak",
      dryRun: true,
      fixturesDir,
    });
    expect(result.status).toBe("collision");
  });

  it("disambiguerer IKKE en vare uten variant-segment (ren kollisjon rapporteres)", async () => {
    await writeFile(
      path.join(fixturesDir, "acquired-selection.json"),
      `${JSON.stringify([
        {
          foodId: "12.017",
          ingredientId: "ing-mvt-bakepulver",
          slug: "bakepulver",
          canonicalName: "Bakepulver",
          category: "annet",
          rationale: "test",
        },
      ])}\n`,
    );
    const result = await runNutritionAcquire({
      foods: [food("12.018", "12.0", "Bakepulver")],
      foodId: "12.018",
      dryRun: true,
      fixturesDir,
    });
    expect(result.status).toBe("collision");
  });

  it("gir en tørket urt eget navn når den ferske finnes, men ikke andre tørkede varer (#887)", async () => {
    const existing = [
      ["06.111", "basilikum", "Basilikum", "krydder_urter"],
      ["13.001", "aprikos", "Aprikos", "frukt"],
    ].map(([foodId, slug, canonicalName, category]) => ({
      foodId,
      ingredientId: `ing-mvt-${slug}`,
      slug,
      canonicalName,
      category,
      rationale: "test",
    }));
    await writeFile(
      path.join(fixturesDir, "acquired-selection.json"),
      `${JSON.stringify(existing)}\n`,
    );
    const foods = [
      food("06.151", "16", "Basilikum, tørket"),
      food("06.523", "13.2", "Aprikos, tørket"),
    ];
    const acquire = (foodId: string) =>
      runNutritionAcquire({ foods, foodId, dryRun: true, fixturesDir });
    expect(await acquire("06.151")).toMatchObject({
      status: "acquired",
      ingredientId: "ing-mvt-torket-basilikum",
      category: "krydder_urter",
    });
    expect((await acquire("06.523")).status).toBe("collision");
  });
});
