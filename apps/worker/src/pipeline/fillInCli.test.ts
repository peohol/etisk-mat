import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { Recipe, RecipeCandidate } from "@etisk-mat/domain";
import { POORE_NEMECEK_PRODUCT_NAMES } from "@etisk-mat/impact";
import {
  applyEnvironmentFillIn,
  applyMassFillIn,
  buildFillInTemplate,
  FillInTemplate,
  handleFillIn,
} from "./fillInCli";
import {
  createFilePipelineStores,
  ensurePipelineDirs,
  listImportedRecipes,
  loadCandidate,
} from "./fileStores";

/**
 * Admin-utfylling (ADR 0095): mal-skriving, masse-apply på oppskriftslinja, og re-inntak av en
 * tilbakeholdt kandidat (blocked_on_ingredients → canonicalized).
 */

const TS = "2026-06-16T00:00:00.000Z";

/** Guacamole med avokado som «2 stk» (ingen kanonisk mengde ⇒ masse-hull) + uspesifisert salt. */
function parkedRecipe(): Recipe {
  return Recipe.parse({
    id: "recipe-guac",
    title: "Guacamole",
    slug: "guacamole",
    servings: 2,
    ingredients: [
      { ingredientId: "ing-avokado", displayQuantity: 2, displayUnit: "stk" },
      { ingredientId: "ing-salt", unspecifiedQuantity: true, note: "etter behov" },
    ],
    steps: ["Mos avokado."],
    source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
    createdAt: TS,
    updatedAt: TS,
  });
}

describe("applyMassFillIn (ADR 0095)", () => {
  it("setter canonicalQuantity/canonicalUnit + note på stk-linja", () => {
    const template = FillInTemplate.parse({
      candidateId: "cand-guac",
      entries: [
        {
          ingredientId: "ing-avokado",
          name: "Avokado",
          missing: ["masse", "ernæring", "miljø"],
          canonicalQuantity: 200,
          canonicalUnit: "g",
          rationale: "2 stk avokado ≈ 200 g (admin-estimat)",
        },
      ],
    });
    const out = applyMassFillIn(parkedRecipe(), template);
    expect(out.applied).toHaveLength(1);
    const line = out.recipe.ingredients.find((l) => l.ingredientId === "ing-avokado");
    expect(line?.canonicalQuantity).toBe(200);
    expect(line?.canonicalUnit).toBe("g");
    expect(line?.note).toContain("Admin-utfylling");
  });

  it("hopper over en mengde uten rationale (kilde påkrevd)", () => {
    const template = FillInTemplate.parse({
      candidateId: "c",
      entries: [
        {
          ingredientId: "ing-avokado",
          name: "Avokado",
          missing: ["masse"],
          canonicalQuantity: 200,
          canonicalUnit: "g",
          rationale: null,
        },
      ],
    });
    const out = applyMassFillIn(parkedRecipe(), template);
    expect(out.applied).toHaveLength(0);
    expect(out.skipped.join(" ")).toContain("rationale er påkrevd");
  });

  it("hopper over når ingen stk-linje uten kanonisk mengde matcher ingrediensen", () => {
    const template = FillInTemplate.parse({
      candidateId: "c",
      entries: [
        {
          ingredientId: "ing-ukjent",
          name: "Ukjent",
          missing: ["masse"],
          canonicalQuantity: 50,
          canonicalUnit: "g",
          rationale: "x",
        },
      ],
    });
    const out = applyMassFillIn(parkedRecipe(), template);
    expect(out.applied).toHaveLength(0);
    expect(out.skipped.join(" ")).toContain("ingen stk-linje");
  });
});

describe("applyEnvironmentFillIn (ADR 0095)", () => {
  let fixturesDir: string;

  beforeEach(async () => {
    fixturesDir = await mkdtemp(path.join(tmpdir(), "fill-in-impact-"));
    await writeFile(path.join(fixturesDir, "acquired-environment-selection.json"), "[]\n", "utf8");
  });

  it("mapper ingrediens til P&N-produkt og skriver til injisert fixtur", async () => {
    const product = POORE_NEMECEK_PRODUCT_NAMES[0]!;
    const template = FillInTemplate.parse({
      candidateId: "c",
      entries: [
        {
          ingredientId: "ing-fill-test",
          name: "Testvare",
          missing: ["miljø"],
          pooreNemecekProduct: product,
          rationale: "passer kategorien",
        },
      ],
    });
    const out = applyEnvironmentFillIn(template, fixturesDir);
    expect(out.acquired).toHaveLength(1);
    expect(out.acquired[0]?.product).toBe(product);
    const written = JSON.parse(
      await readFile(path.join(fixturesDir, "acquired-environment-selection.json"), "utf8"),
    ) as { ingredientId: string }[];
    expect(written.some((s) => s.ingredientId === "ing-fill-test")).toBe(true);
  });

  it("hopper over ukjent P&N-produkt (uten å kaste)", () => {
    const template = FillInTemplate.parse({
      candidateId: "c",
      entries: [
        {
          ingredientId: "ing-x",
          name: "X",
          missing: ["miljø"],
          pooreNemecekProduct: "Ikke Et Ekte Produkt",
          rationale: "x",
        },
      ],
    });
    const out = applyEnvironmentFillIn(template, fixturesDir);
    expect(out.acquired).toHaveLength(0);
    expect(out.skipped.join(" ")).toContain("ukjent P&N-produkt");
  });

  it("hopper over miljø uten rationale (kilde påkrevd)", () => {
    const product = POORE_NEMECEK_PRODUCT_NAMES[0]!;
    const template = FillInTemplate.parse({
      candidateId: "c",
      entries: [
        {
          ingredientId: "ing-y",
          name: "Y",
          missing: ["miljø"],
          pooreNemecekProduct: product,
          rationale: null,
        },
      ],
    });
    const out = applyEnvironmentFillIn(template, fixturesDir);
    expect(out.acquired).toHaveLength(0);
    expect(out.skipped.join(" ")).toContain("rationale er påkrevd");
  });
});

describe("buildFillInTemplate", () => {
  it("lager én rad per hull med tomme (null) masse-felter", () => {
    const template = buildFillInTemplate("cand-1", "Guacamole", [
      { ingredientId: "ing-avokado", name: "Avokado", missing: ["masse", "miljø"] },
    ]);
    expect(template.candidateId).toBe("cand-1");
    expect(template.entries).toHaveLength(1);
    expect(template.entries[0]?.canonicalQuantity).toBeNull();
    expect(template.entries[0]?.pooreNemecekProduct).toBeNull();
    expect(template.entries[0]?.rationale).toBeNull();
    expect(template.entries[0]?.missing).toEqual(["masse", "miljø"]);
    // Gyldige P&N-produktnavn følger med som hjelp til å fylle miljø.
    expect((template.pooreNemecekProductOptions ?? []).length).toBeGreaterThan(0);
  });
});

describe("handleFillIn (ende-til-ende)", () => {
  let baseDir: string;

  beforeEach(async () => {
    baseDir = await mkdtemp(path.join(tmpdir(), "fill-in-"));
    await ensurePipelineDirs(baseDir);
  });

  async function seedParked(): Promise<void> {
    const stores = createFilePipelineStores(baseDir, { now: () => new Date(TS) });
    const candidate = RecipeCandidate.parse({
      id: "cand-guac",
      status: "blocked_on_ingredients",
      sourceRecordId: "src-test",
      sourceUrl: "https://www.example.com/g",
      fingerprint: "url:example.com/g",
      recipeId: "recipe-guac",
      lastError:
        "HOLDT TILBAKE (for lite kildebelagt data). Mangler: Avokado mangler masse, ernæring, miljø.",
      provenanceRunIds: ["a", "b", "c", "d"],
      discoveredAt: TS,
      statusChangedAt: TS,
    });
    await stores.candidates.save(candidate);
    await mkdir(path.join(baseDir, "work", "cand-guac"), { recursive: true });
    await writeFile(
      path.join(baseDir, "work", "cand-guac", "recipe.json"),
      JSON.stringify(parkedRecipe(), null, 2),
      "utf8",
    );
    await writeFile(
      path.join(baseDir, "recipes", "recipe-guac.json"),
      JSON.stringify({
        recipe: parkedRecipe(),
        sourceIngredientLines: [],
        candidateId: "cand-guac",
      }),
      "utf8",
    );
  }

  it("--list viser tilbakeholdte kandidater med arbeidslista", async () => {
    await seedParked();
    const result = await handleFillIn(baseDir, { list: true });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("cand-guac");
    expect(result.message).toContain("Avokado mangler masse");
  });

  it("--candidate skriver en utfyllingsmal med hull-linjene", async () => {
    await seedParked();
    const result = await handleFillIn(baseDir, { candidateId: "cand-guac" });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Skrev utfyllingsmal");
    const template = FillInTemplate.parse(
      JSON.parse(await readFile(path.join(baseDir, "work", "cand-guac", "fill-in.json"), "utf8")),
    );
    expect(
      template.entries.some((e) => e.ingredientId === "ing-avokado" && e.missing.includes("masse")),
    ).toBe(true);
  });

  it("--candidate nekter å skrive en TOM mal for en 100 %-uspesifisert oppskrift (ADR 0163)", async () => {
    // «Stekt ris»-klassen (Fase A-funn #3): alle linjer «etter smak» ⇒ tom arbeidsliste. Før skrev
    // vi en tom mal (blindvei for admin) – nå forklares situasjonen i stedet.
    const stores = createFilePipelineStores(baseDir, { now: () => new Date(TS) });
    const candidate = RecipeCandidate.parse({
      id: "cand-stekt-ris",
      status: "blocked_on_ingredients",
      sourceRecordId: "src-test",
      sourceUrl: "https://www.example.com/r",
      fingerprint: "url:example.com/r",
      recipeId: "recipe-stekt-ris",
      provenanceRunIds: ["a", "b", "c", "d"],
      discoveredAt: TS,
      statusChangedAt: TS,
    });
    await stores.candidates.save(candidate);
    await mkdir(path.join(baseDir, "work", "cand-stekt-ris"), { recursive: true });
    const recipe = Recipe.parse({
      id: "recipe-stekt-ris",
      title: "Stekt ris",
      slug: "stekt-ris",
      servings: 2,
      ingredients: [
        { ingredientId: "ing-ris", unspecifiedQuantity: true, note: "etter behov" },
        { ingredientId: "ing-egg", unspecifiedQuantity: true, note: "etter smak" },
      ],
      steps: ["Stek risen med egg."],
      source: { id: "srcm-x", sourceType: "database", title: "Testkilde", retrievedAt: TS },
      createdAt: TS,
      updatedAt: TS,
    });
    await writeFile(
      path.join(baseDir, "work", "cand-stekt-ris", "recipe.json"),
      JSON.stringify(recipe, null, 2),
      "utf8",
    );

    const result = await handleFillIn(baseDir, { candidateId: "cand-stekt-ris" });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("ingen fyllbare hull");
    expect(result.message).toContain("mal uten mengder");
    // Ingen tom mal skrevet.
    const { existsSync } = await import("node:fs");
    expect(existsSync(path.join(baseDir, "work", "cand-stekt-ris", "fill-in.json"))).toBe(false);
  });

  it("--apply setter masse og re-innta kandidaten (→ canonicalized)", async () => {
    await seedParked();
    // Admin fyller mala.
    const filled = {
      candidateId: "cand-guac",
      entries: [
        {
          ingredientId: "ing-avokado",
          name: "Avokado",
          missing: ["masse", "ernæring", "miljø"],
          canonicalQuantity: 200,
          canonicalUnit: "g",
          rationale: "2 stk ≈ 200 g",
        },
      ],
    };
    await writeFile(
      path.join(baseDir, "work", "cand-guac", "fill-in.json"),
      JSON.stringify(filled, null, 2),
      "utf8",
    );

    const result = await handleFillIn(baseDir, {
      candidateId: "cand-guac",
      apply: true,
      now: () => new Date(TS),
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("canonicalized");

    // Kandidaten er re-inntatt.
    const reloaded = await loadCandidate(baseDir, "cand-guac");
    expect(reloaded.status).toBe("canonicalized");

    // recipe.json har fått kanonisk masse på avokado-linja.
    const recipe = Recipe.parse(
      JSON.parse(await readFile(path.join(baseDir, "work", "cand-guac", "recipe.json"), "utf8")),
    );
    const line = recipe.ingredients.find((l) => l.ingredientId === "ing-avokado");
    expect(line?.canonicalQuantity).toBe(200);
    expect(line?.canonicalUnit).toBe("g");
    // Oppskriften følger med, ellers mister en senere ny kjøring vekten (#798).
    expect((await listImportedRecipes(baseDir))[0]?.recipe.ingredients).toEqual(recipe.ingredients);
  });

  it("--apply mapper miljø (injisert impact-fixtur) og re-innta kandidaten", async () => {
    await seedParked();
    const fixturesDir = await mkdtemp(path.join(tmpdir(), "fill-in-impact-"));
    await writeFile(path.join(fixturesDir, "acquired-environment-selection.json"), "[]\n", "utf8");
    const product = POORE_NEMECEK_PRODUCT_NAMES[0]!;
    const filled = {
      candidateId: "cand-guac",
      entries: [
        {
          ingredientId: "ing-fill-miljo",
          name: "Testvare",
          missing: ["miljø"],
          pooreNemecekProduct: product,
          rationale: "passer kategorien",
        },
      ],
    };
    await writeFile(
      path.join(baseDir, "work", "cand-guac", "fill-in.json"),
      JSON.stringify(filled, null, 2),
      "utf8",
    );

    const result = await handleFillIn(baseDir, {
      candidateId: "cand-guac",
      apply: true,
      now: () => new Date(TS),
      impactFixturesDir: fixturesDir,
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("miljø → P&N");
    expect((await loadCandidate(baseDir, "cand-guac")).status).toBe("canonicalized");
    const written = JSON.parse(
      await readFile(path.join(fixturesDir, "acquired-environment-selection.json"), "utf8"),
    ) as { ingredientId: string }[];
    expect(written.some((s) => s.ingredientId === "ing-fill-miljo")).toBe(true);
  });

  it("avviser apply når kandidaten ikke er tilbakeholdt", async () => {
    const stores = createFilePipelineStores(baseDir, { now: () => new Date(TS) });
    await stores.candidates.save(
      RecipeCandidate.parse({
        id: "cand-pub",
        status: "published",
        sourceRecordId: "src-test",
        sourceUrl: "https://www.example.com/p",
        fingerprint: "url:example.com/p",
        recipeId: "recipe-guac",
        provenanceRunIds: ["a"],
        discoveredAt: TS,
        statusChangedAt: TS,
      }),
    );
    const result = await handleFillIn(baseDir, { candidateId: "cand-pub", apply: true });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("blocked_on_ingredients");
  });
});
