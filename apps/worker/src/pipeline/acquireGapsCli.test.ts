import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ApiFood } from "@etisk-mat/matvaretabellen";
import { handleAcquireGaps } from "./acquireGapsCli";

const TS = "2026-06-14T10:00:00.000Z";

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

// Fake-katalog: brokkoli (entydig), paprika (to varianter → tvetydig), fløte (entydig, meieri).
const CATALOGUE: ApiFood[] = [
  food("99.001", "06.1", "Brokkoli, rå"),
  food("99.010", "06.2", "Paprika, rød, rå"),
  food("99.011", "06.3", "Paprika, grønn, rå"),
  food("99.020", "01.1", "Fløte, rå"),
];

const RECIPE = {
  id: "recipe-test-gryte",
  title: "Testgryte",
  slug: "testgryte",
  servings: 4,
  ingredients: [
    { ingredientId: "ing-brokkoli", displayQuantity: 200, displayUnit: "g", canonicalQuantity: 200, canonicalUnit: "g" },
    { ingredientId: "ing-paprika", displayQuantity: 100, displayUnit: "g", canonicalQuantity: 100, canonicalUnit: "g" },
    { ingredientId: "ing-flote", displayQuantity: 200, displayUnit: "ml", canonicalQuantity: 200, canonicalUnit: "ml" },
  ],
  steps: ["Bland alt.", "Server."],
  source: { id: "src-meta-1", sourceType: "manual_entry", title: "Godkjent kilde", url: "https://example.com/x", retrievedAt: TS },
  createdAt: TS,
  updatedAt: TS,
};

const EXTRACT = {
  title: "Testgryte",
  language: "nb",
  ingredientLines: ["200 g brokkoli", "1 paprika", "2 dl fløte"],
  steps: ["Bland alt.", "Server."],
  servings: 4,
  sourceUrl: "https://example.com/x",
};

const CANDIDATE = {
  id: "cand-acq-1",
  status: "deduped",
  sourceRecordId: "src-etisk-mat-egne-oppskrifter",
  sourceUrl: "https://example.com/x",
  fingerprint: "url:example.com/x",
  recipeId: "recipe-test-gryte",
  discoveredAt: TS,
  statusChangedAt: TS,
};

describe("handleAcquireGaps (ADR 0076)", () => {
  let baseDir: string;
  let nutritionFixturesDir: string;
  let impactFixturesDir: string;

  beforeEach(async () => {
    baseDir = await mkdtemp(path.join(tmpdir(), "acq-gaps-"));
    await mkdir(path.join(baseDir, "candidates"), { recursive: true });
    await mkdir(path.join(baseDir, "work", CANDIDATE.id), { recursive: true });
    await writeFile(path.join(baseDir, "candidates", `${CANDIDATE.id}.json`), JSON.stringify(CANDIDATE));
    await writeFile(path.join(baseDir, "work", CANDIDATE.id, "recipe.json"), JSON.stringify(RECIPE));
    await writeFile(path.join(baseDir, "work", CANDIDATE.id, "extract.json"), JSON.stringify(EXTRACT));

    nutritionFixturesDir = await mkdtemp(path.join(tmpdir(), "acq-nut-"));
    await writeFile(path.join(nutritionFixturesDir, "acquired-selection.json"), "[]\n");
    impactFixturesDir = await mkdtemp(path.join(tmpdir(), "acq-imp-"));
    for (const f of [
      "acquired-environment-selection.json",
      "acquired-biodiversity-selection.json",
      "acquired-welfare-selection.json",
    ]) {
      await writeFile(path.join(impactFixturesDir, f), "[]\n");
    }
  });

  afterEach(() => {
    baseDir = nutritionFixturesDir = impactFixturesDir = "";
  });

  function run(dryRun: boolean) {
    return handleAcquireGaps(CANDIDATE.id, baseDir, {
      dryRun,
      foods: CATALOGUE,
      nutritionFixturesDir,
      impactFixturesDir,
      alreadyMappedEnv: new Set<string>(),
      alreadyMappedWelfare: new Set<string>(),
      nonNorwegianDairy: new Set<string>(),
    });
  }

  it("henter entydige ingredienser (med full dekning) og sender tvetydige til review", async () => {
    const result = await run(true);
    expect(result.ok).toBe(true);
    // Brokkoli (entydig grønnsak): ernæring + miljø + biodiversitet.
    expect(result.message).toContain("ing-mvt-brokkoli");
    expect(result.message).toMatch(/brokkoli.*ernæring.*P&N.*biodiversitet/s);
    // Fløte (meieri): også dyrevelferd (melkeku).
    expect(result.message).toContain("ing-mvt-flote");
    expect(result.message).toContain("dyrevelferd (melkeku)");
    // Paprika (to varianter → tvetydig): review.
    expect(result.message).toMatch(/REVIEW.*ing-paprika/s);
    expect(result.message).toContain("2 ingrediens(er) ville blitt hentet/toppet opp, 1 til review");
  });

  it("dry-run skriver ingenting til fixturene", async () => {
    const { readFileSync } = await import("node:fs");
    await run(true);
    expect(JSON.parse(readFileSync(path.join(impactFixturesDir, "acquired-environment-selection.json"), "utf8"))).toHaveLength(0);
    expect(JSON.parse(readFileSync(path.join(impactFixturesDir, "acquired-biodiversity-selection.json"), "utf8"))).toHaveLength(0);
  });

  it("hopper over biodiversitet for ingrediens som alt er i kuratert BIO_ROWS (regresjon – ellers dup-crash)", async () => {
    // Uten denne vakta ville en allerede-kuratert ingrediens fått en DUPLIKAT biodiversitets-mapping
    // skrevet til fixturen, som bryter ALL_BIO_ROWS-invarianten ved neste innlasting.
    const result = await handleAcquireGaps(CANDIDATE.id, baseDir, {
      dryRun: true,
      foods: CATALOGUE,
      nutritionFixturesDir,
      impactFixturesDir,
      alreadyMappedEnv: new Set<string>(),
      alreadyMappedBio: new Set<string>(["ing-mvt-brokkoli"]),
      alreadyMappedWelfare: new Set<string>(),
      nonNorwegianDairy: new Set<string>(),
    });
    const brokkoliLine = result.message.split("\n").find((l) => l.includes("ing-brokkoli")) ?? "";
    expect(brokkoliLine).toContain("ing-mvt-brokkoli");
    expect(brokkoliLine).not.toContain("biodiversitet");
  });

  it("tråder eksisterende P&N-produkt til biodiversitet ved top-up (Codex P2)", async () => {
    // Ingrediens som alt har miljømapping (env hoppes over) men mangler biodiversitet. Produktet
    // «Palm Oil» MÅ gi very_high – ikke kategori-fallbacken (fett_olje → low).
    const candId = "cand-olje";
    await mkdir(path.join(baseDir, "work", candId), { recursive: true });
    await writeFile(
      path.join(baseDir, "candidates", `${candId}.json`),
      JSON.stringify({ ...CANDIDATE, id: candId, recipeId: "recipe-olje" }),
    );
    await writeFile(
      path.join(baseDir, "work", candId, "recipe.json"),
      JSON.stringify({
        ...RECIPE,
        id: "recipe-olje",
        slug: "olje",
        ingredients: [
          { ingredientId: "ing-testolje", displayQuantity: 15, displayUnit: "g", canonicalQuantity: 15, canonicalUnit: "g" },
        ],
      }),
    );
    await writeFile(
      path.join(baseDir, "work", candId, "extract.json"),
      JSON.stringify({ ...EXTRACT, title: "Olje", ingredientLines: ["1 ss testolje"] }),
    );

    const result = await handleAcquireGaps(candId, baseDir, {
      dryRun: true,
      foods: [food("99.030", "08.1", "Testolje, rå")],
      nutritionFixturesDir,
      impactFixturesDir,
      alreadyMappedEnv: new Set<string>(["ing-mvt-testolje"]),
      alreadyMappedBio: new Set<string>(),
      alreadyMappedWelfare: new Set<string>(),
      nonNorwegianDairy: new Set<string>(),
      envProductById: new Map<string, string>([["ing-mvt-testolje", "Palm Oil"]]),
    });
    expect(result.message).toContain("biodiversitet (very_high)");
    expect(result.message).not.toContain("biodiversitet (low)");
  });

  it("avviser kjøring når kandidaten ikke er «deduped»", async () => {
    await writeFile(
      path.join(baseDir, "candidates", `${CANDIDATE.id}.json`),
      JSON.stringify({ ...CANDIDATE, status: "canonicalized" }),
    );
    const result = await run(true);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("acquire-gaps kjøres på «deduped»");
  });
});
