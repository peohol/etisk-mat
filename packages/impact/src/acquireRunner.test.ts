import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ALL_AGRIBALYSE_FALLBACK_SELECTION } from "./agribalyseFallback";
import { runBiodiversityAcquire, runEnvironmentAcquire, runWelfareAcquire } from "./acquireRunner";

function makeFixtures(): string {
  const dir = mkdtempSync(join(tmpdir(), "impact-acq-"));
  writeFileSync(join(dir, "acquired-environment-selection.json"), "[]\n");
  writeFileSync(join(dir, "acquired-biodiversity-selection.json"), "[]\n");
  writeFileSync(join(dir, "acquired-welfare-sources.json"), "[]\n");
  return dir;
}

function read(dir: string, file: string): unknown[] {
  return JSON.parse(readFileSync(join(dir, file), "utf8")) as unknown[];
}

describe("impact acquireRunner (ADR 0076)", () => {
  let dir: string;
  afterEach(() => {
    dir = "";
  });

  it("skriver P&N-, biodiversitets- og velferdsmapping til fixturene", () => {
    dir = makeFixtures();
    const env = runEnvironmentAcquire({
      ingredientId: "ing-mvt-melk",
      name: "melk",
      category: "meieri",
      fixturesDir: dir,
    });
    const bio = runBiodiversityAcquire({
      ingredientId: "ing-mvt-melk",
      name: "melk",
      category: "meieri",
      fixturesDir: dir,
    });
    const welfare = runWelfareAcquire({
      ingredientId: "ing-mvt-melk",
      sourceAnimal: "melkeku",
      fixturesDir: dir,
    });

    expect(env.status).toBe("acquired");
    expect(env.product).toBe("Milk");
    expect(bio.status).toBe("acquired");
    expect(bio.risk).toBe("moderate");
    expect(welfare.status).toBe("acquired");

    expect(read(dir, "acquired-environment-selection.json")).toHaveLength(1);
    expect(read(dir, "acquired-biodiversity-selection.json")).toHaveLength(1);
    const welfareRows = read(dir, "acquired-welfare-sources.json") as {
      ingredientId: string;
      sourceAnimal: string;
    }[];
    expect(welfareRows).toHaveLength(1);
    expect(welfareRows[0]).toMatchObject({ ingredientId: "ing-mvt-melk", sourceAnimal: "melkeku" });
  });

  it("skriver ikke P&N-rad for en ingrediens med AGRIBALYSE-fallback (ADR 0107, #669)", () => {
    dir = makeFixtures();
    for (const { ingredientId } of ALL_AGRIBALYSE_FALLBACK_SELECTION) {
      const env = runEnvironmentAcquire({
        ingredientId,
        product: "Other Vegetables",
        fixturesDir: dir,
      });
      expect(env.status, ingredientId).toBe("covered_by_fallback");
    }
    expect(read(dir, "acquired-environment-selection.json")).toEqual([]);
  });

  it("generaliserer til sau/lam/geit (ikke bare melkeku) og er idempotent", () => {
    dir = makeFixtures();
    const goat = runWelfareAcquire({
      ingredientId: "ing-mvt-geitost",
      sourceAnimal: "geit",
      fixturesDir: dir,
    });
    expect(goat.status).toBe("acquired");
    expect(goat.message).toContain("welfare-rubric-goat@0.1.0");
    const again = runWelfareAcquire({
      ingredientId: "ing-mvt-geitost",
      sourceAnimal: "geit",
      fixturesDir: dir,
    });
    expect(again.status).toBe("already_present");
    expect(read(dir, "acquired-welfare-sources.json")).toHaveLength(1);
  });

  it("er idempotent: andre kjøring oppdager duplikat og skriver ikke på nytt", () => {
    dir = makeFixtures();
    runEnvironmentAcquire({
      ingredientId: "ing-mvt-melk",
      name: "melk",
      category: "meieri",
      fixturesDir: dir,
    });
    const again = runEnvironmentAcquire({
      ingredientId: "ing-mvt-melk",
      name: "melk",
      category: "meieri",
      fixturesDir: dir,
    });
    expect(again.status).toBe("already_present");
    expect(read(dir, "acquired-environment-selection.json")).toHaveLength(1);
  });

  it("returnerer no_suggestion (→ review) når ingen trygg kategori finnes", () => {
    dir = makeFixtures();
    const env = runEnvironmentAcquire({
      ingredientId: "ing-mvt-safran",
      name: "safran",
      category: "krydder_urter",
      fixturesDir: dir,
    });
    const bio = runBiodiversityAcquire({
      ingredientId: "ing-mvt-safran",
      name: "safran",
      category: "krydder_urter",
      fixturesDir: dir,
    });
    expect(env.status).toBe("no_suggestion");
    expect(bio.status).toBe("no_suggestion");
    expect(read(dir, "acquired-environment-selection.json")).toHaveLength(0);
  });

  it("dry-run skriver ingenting", () => {
    dir = makeFixtures();
    const env = runEnvironmentAcquire({
      ingredientId: "ing-mvt-melk",
      name: "melk",
      category: "meieri",
      dryRun: true,
      fixturesDir: dir,
    });
    expect(env.status).toBe("acquired");
    expect(read(dir, "acquired-environment-selection.json")).toHaveLength(0);
  });
});
