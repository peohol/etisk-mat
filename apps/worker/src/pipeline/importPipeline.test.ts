import { describe, expect, it } from "vitest";
import { SourceRecord, type RecipeCandidate, type RejectedCandidate } from "@etisk-mat/domain";
import { createStubModelClient } from "@etisk-mat/agents";
import type { ModelRequest } from "@etisk-mat/agents";
import { runImportPipeline, type CorpusPort, type ImportPipelineDeps } from "./importPipeline";

const TS = "2026-06-12T10:00:00.000Z";
const fixedNow = () => new Date(TS);

/** Test-kilde som passerer ADR 0051-gaten (testen skal ikke avhenge av det reelle registeret). */
const TEST_SOURCE_RECORD = SourceRecord.parse({
  id: "src-godkjent-domene",
  title: "Godkjent testdomene",
  sourceType: "manual_entry",
  url: "https://www.example.com/oppskrift",
  license: "Test-lisens (fixture).",
  reliabilityTier: "high",
  approvalStatus: "approved",
  allowedUse: "full",
  allowedForDimensions: ["recipe"],
  retrievalMethodsAllowed: ["manual"],
  createdAt: TS,
  updatedAt: TS,
});

const INPUT = {
  sourceRecordId: "src-godkjent-domene",
  sourceUrl: "https://www.example.com/oppskrift/red-lentil-stew/",
  rawSourceContent:
    "<html><h1>Red Lentil Stew</h1><p>Serves <b>4</b></p>1 cup (200 g) red lentils. Simmer for 20 minutes.</html>",
};

const VALID_EXTRACT = {
  title: "Red Lentil Stew",
  language: "en",
  ingredientLines: ["1 cup (200 g) red lentils"],
  steps: ["Rinse the lentils.", "Simmer for 20 minutes."],
  servings: 4,
  servingsText: "Serves 4",
  sourceUrl: INPUT.sourceUrl,
};

const VALID_RECIPE = {
  id: "recipe-linsegryte-med-gulrot",
  title: "Linsegryte med gulrot",
  slug: "linsegryte-med-gulrot",
  servings: 4,
  ingredients: [
    {
      ingredientId: "ing-rode-linser",
      sourceLines: ["1 cup (200 g) red lentils"],
      displayQuantity: 200,
      displayUnit: "g",
      canonicalQuantity: 200,
      canonicalUnit: "g",
      condition: "tørket",
    },
  ],
  steps: ["Skyll linsene.", "La småkoke i 20 minutter."],
  categories: { meals: ["middag"], servingRoles: ["hovedrett"], dishTypes: ["gryterett"] },
  source: {
    id: "src-meta-1",
    sourceType: "manual_entry",
    title: "Godkjent kilde",
    url: INPUT.sourceUrl,
    retrievedAt: TS,
  },
  createdAt: TS,
  updatedAt: TS,
};

/** Samme kilde, med disse ingredienslinjene i tillegg, så uthentingens tall står i råkilden. */
const inputWith = (...lines: string[]) => ({
  ...INPUT,
  rawSourceContent: `${INPUT.rawSourceContent}\n${lines.join("\n")}`,
});

const UNIQUE_DECISION = {
  decision: "unique",
  reasoning: "Ingen eksisterende rett med samme profil.",
  confidence: 0.9,
};

/** Stub-modell som svarer per prompt-nøkkel (extraction/standardisering/dedup). */
function stubClient(overrides: Partial<Record<string, (request: ModelRequest) => string>> = {}) {
  return createStubModelClient((request) => {
    const key = request.promptVersion.promptKey;
    const override = overrides[key];
    if (override) return override(request);
    if (key === "recipe-extraction") return JSON.stringify(VALID_EXTRACT);
    if (key === "recipe-standardization") return JSON.stringify(VALID_RECIPE);
    if (key === "recipe-dedup") return JSON.stringify(UNIQUE_DECISION);
    throw new Error(`Uventet prompt i testen: ${key}`);
  });
}

function memoryDeps(
  options: {
    client?: ImportPipelineDeps["client"];
    archiveHasFingerprint?: boolean;
    corpusHasFingerprint?: boolean;
    comparable?: Awaited<ReturnType<CorpusPort["findComparableRecipes"]>>;
    sourceRecords?: SourceRecord[];
  } = {},
) {
  const savedCandidates: RecipeCandidate[] = [];
  const savedRejected: RejectedCandidate[] = [];
  let idCounter = 0;
  const deps: ImportPipelineDeps = {
    client: options.client ?? stubClient(),
    candidates: {
      save: (candidate) => {
        savedCandidates.push(candidate);
        return Promise.resolve();
      },
    },
    rejected: {
      existsByFingerprint: () => Promise.resolve(options.archiveHasFingerprint ?? false),
      save: (rejected) => {
        savedRejected.push(rejected);
        return Promise.resolve();
      },
    },
    corpus: {
      hasFingerprint: () => Promise.resolve(options.corpusHasFingerprint ?? false),
      findComparableRecipes: () => Promise.resolve(options.comparable ?? []),
    },
    ingredients: {
      listCanonical: () => Promise.resolve([]),
      saveDraft: () => Promise.resolve(),
      getById: () => Promise.resolve(undefined),
    },
    evidence: {
      nutritionFor: () => Promise.resolve([]),
      environmentFor: () => Promise.resolve([]),
      welfareFor: () => Promise.resolve([]),
    },
    sourceRecords: options.sourceRecords ?? [TEST_SOURCE_RECORD],
    now: fixedNow,
    createId: () => `id-${(idCounter += 1)}`,
  };
  return { deps, savedCandidates, savedRejected };
}

function statusHistory(saved: RecipeCandidate[]): string[] {
  return saved.map((candidate) => candidate.status);
}

describe("runImportPipeline (in-memory, frakoblet)", () => {
  it("unik kandidat går hele import-løypa: fetched → … → deduped", async () => {
    const { deps, savedCandidates } = memoryDeps();
    const result = await runImportPipeline(INPUT, deps);

    expect(result.outcome).toBe("imported");
    expect(statusHistory(savedCandidates)).toEqual([
      "fetched",
      "prefiltered",
      "extracted",
      "standardized",
      "parsed",
      "deduped",
    ]);
    expect(result.candidate.provenanceRunIds).toHaveLength(3);
    expect(result.candidate.sourceLanguage).toBe("en");
    expect(result.candidate.recipeId).toBe("recipe-linsegryte-med-gulrot");
    expect(result.recipe?.title).toBe("Linsegryte med gulrot");
    expect(result.runs.map((run) => run.status)).toEqual(["succeeded", "succeeded", "succeeded"]);
    // Provenance settes deterministisk fra kandidaten + kilderegisteret (ADR 0055).
    expect(result.recipe?.source).toMatchObject({
      sourceRecordId: INPUT.sourceRecordId,
      sourceType: "manual_entry",
      url: INPUT.sourceUrl,
      retrievalMethod: "manual",
      reliabilityTier: "high",
    });
  });

  it("merker antallet porsjoner som anslag når kilden ikke oppgir det (#674)", async () => {
    const { servings: _servings, servingsText: _text, ...withoutServings } = VALID_EXTRACT;
    const client = stubClient({ "recipe-extraction": () => JSON.stringify(withoutServings) });
    const result = await runImportPipeline(INPUT, memoryDeps({ client }).deps);
    expect(result.outcome).toBe("imported");
    expect(result.recipe).toMatchObject({ servings: 4, servingsNotInSource: true });
  });

  it("stopper uten serveringsrolle og ved ukjent kategori, og tar vare på gyldige (#825)", async () => {
    const importWith = async (categories: unknown) => {
      const client = stubClient({
        "recipe-standardization": () => JSON.stringify({ ...VALID_RECIPE, categories }),
      });
      const { deps, savedCandidates } = memoryDeps({ client });
      return { result: await runImportPipeline(INPUT, deps), candidate: savedCandidates.at(-1) };
    };
    for (const categories of [undefined, { meals: ["middag"], dishTypes: ["suppe"] }]) {
      const { result, candidate } = await importWith(categories);
      expect(result.haltedAt).toBe("standardize");
      expect(candidate?.lastError).toContain("mangler serveringsrolle");
    }
    const unknown = await importWith({ servingRoles: ["hovedrett"], dishTypes: ["supe"] });
    expect(unknown.result.haltedAt).toBe("standardize");
    // Bare serveringsrollen kreves.
    const { result } = await importWith({ servingRoles: ["tilbehor", "snacks"] });
    expect(result.recipe?.categories).toEqual({
      meals: [],
      servingRoles: ["tilbehor", "snacks"],
      dishTypes: [],
    });
  });

  it("stopper når oppskriften har et annet antall porsjoner enn kilden (#674)", async () => {
    const client = stubClient({
      "recipe-standardization": () => JSON.stringify({ ...VALID_RECIPE, servings: 2 }),
    });
    const { deps, savedCandidates } = memoryDeps({ client });
    const result = await runImportPipeline(INPUT, deps);
    expect(result.haltedAt).toBe("standardize");
    expect(savedCandidates.at(-1)?.lastError).toContain("Kilden oppgir 4 porsjoner");
  });

  it("gir modellen antallet koden regner ut av et intervall, og tar vare på intervallet (#674)", async () => {
    const { servings: _servings, ...extract } = VALID_EXTRACT;
    let standardizePrompt = "";
    const client = stubClient({
      "recipe-extraction": () => JSON.stringify({ ...extract, servingsText: "Serves 6–8" }),
      "recipe-standardization": ({ prompt }) => {
        standardizePrompt = prompt;
        return JSON.stringify({ ...VALID_RECIPE, servings: 7 });
      },
    });
    const result = await runImportPipeline(inputWith("Serves 6–8"), memoryDeps({ client }).deps);
    expect(standardizePrompt).toContain('"servings":7');
    expect(result.recipe).toMatchObject({ servings: 7, servingsRange: { min: 6, max: 8 } });
    expect(result.recipe?.servingsNotInSource).toBeUndefined();
  });

  it("tar samlet tid fra uthentingen, aldri fra modellens eget svar (#689)", async () => {
    const importWith = async (extract: object, source = INPUT) => {
      const client = stubClient({
        "recipe-extraction": () => JSON.stringify({ ...VALID_EXTRACT, ...extract }),
        "recipe-standardization": () => JSON.stringify({ ...VALID_RECIPE, totalTimeMinutes: 35 }),
      });
      return (await runImportPipeline(source, memoryDeps({ client }).deps)).recipe;
    };
    const untimed = await importWith({});
    expect(untimed).toBeDefined();
    expect(untimed?.totalTimeMinutes).toBeUndefined();
    const time = { totalTimeMinutes: 60, totalTimeText: "Time: 1 hour" };
    expect((await importWith(time, inputWith("Time: 1 hour")))?.totalTimeMinutes).toBe(60);
  });

  it("stopper mengder, tider og grader kilden ikke oppgir, og sier hva som er feil (#689)", async () => {
    const butter = {
      ingredientId: "ing-smor",
      sourceLines: ["Butter"],
      displayQuantity: 15,
      displayUnit: "g",
      canonicalQuantity: 15,
      canonicalUnit: "g",
    };
    const client = stubClient({
      "recipe-extraction": () =>
        JSON.stringify({
          ...VALID_EXTRACT,
          ingredientLines: [...VALID_EXTRACT.ingredientLines, "Butter"],
        }),
      "recipe-standardization": () =>
        JSON.stringify({
          ...VALID_RECIPE,
          ingredients: [...VALID_RECIPE.ingredients, butter],
          steps: ["Stek smøret i 5 minutter.", "Sett i ovnen på 200 °C i 20 minutter."],
        }),
    });
    const { deps, savedCandidates } = memoryDeps({ client });
    const result = await runImportPipeline(INPUT, deps);
    expect(result.haltedAt).toBe("standardize");
    const error = savedCandidates.at(-1)?.lastError;
    for (const invented of ["15 g", "«5 minutter»", "«200 °C»"]) expect(error).toContain(invented);
    expect(error).not.toContain("«20 minutter»");
  });

  it("lar ikke modellen sette skår, pris eller publisering (#689)", async () => {
    const client = stubClient({
      "recipe-standardization": () =>
        JSON.stringify({ ...VALID_RECIPE, pricePerServingNok: 12, status: "published" }),
    });
    const { recipe } = await runImportPipeline(INPUT, memoryDeps({ client }).deps);
    expect(recipe).toMatchObject({ status: "draft", scores: [] });
    expect(recipe?.pricePerServingNok).toBeUndefined();
  });

  it("fjerner vekt modellen har anslått for en del, og beholder vekt kilden oppgir (#674)", async () => {
    const ingredientLines = ["3 slices bread", "2 cans (400 g each) tomatoes"];
    const line = (
      ingredientId: string,
      index: number,
      count: number,
      mass: number,
      part: string,
    ) => ({
      ingredientId,
      sourceLines: [ingredientLines[index]],
      displayQuantity: count,
      displayUnit: "stk",
      countedUnit: part,
      canonicalQuantity: mass,
      canonicalUnit: "g",
    });
    const client = stubClient({
      "recipe-extraction": () => JSON.stringify({ ...VALID_EXTRACT, ingredientLines }),
      "recipe-standardization": () =>
        JSON.stringify({
          ...VALID_RECIPE,
          ingredients: [line("ing-loff", 0, 3, 90, "skive"), line("ing-tomat", 1, 2, 800, "boks")],
        }),
    });
    const { deps, savedCandidates } = memoryDeps({ client });
    const result = await runImportPipeline(inputWith(...ingredientLines), deps);
    expect(savedCandidates.at(-1)?.lastError).toBeUndefined();
    expect(result.recipe?.ingredients.map((item) => item.canonicalQuantity)).toEqual([
      undefined,
      800,
    ]);
  });

  it("ikke-godkjent kilde stopper standardiseringen (defense-in-depth, ADR 0051/0055)", async () => {
    const { deps, savedCandidates } = memoryDeps({ sourceRecords: [] });
    const result = await runImportPipeline(INPUT, deps);

    expect(result.outcome).toBe("halted");
    expect(result.haltedAt).toBe("standardize");
    const last = savedCandidates.at(-1);
    expect(last?.status).toBe("extracted");
    expect(last?.lastError).toContain("kilderegisteret");
  });

  it("mengde-kryssjekk stopper når et kildetall ikke gjenfinnes i utkastet (ADR 0101)", async () => {
    // Kilden oppgir «2 dl fløte» (= 200 ml), men standardiserings-svaret bærer bare 20 ml –
    // en mulig feilavlest mengde. Den deterministiske re-parsingen skal fange avviket.
    const client = stubClient({
      "recipe-extraction": () =>
        JSON.stringify({ ...VALID_EXTRACT, ingredientLines: ["2 dl fløte"] }),
      "recipe-standardization": () =>
        JSON.stringify({
          ...VALID_RECIPE,
          ingredients: [
            {
              ingredientId: "ing-flote",
              displayQuantity: 20,
              displayUnit: "ml",
              canonicalQuantity: 20,
              canonicalUnit: "ml",
            },
          ],
        }),
    });
    const { deps, savedCandidates } = memoryDeps({ client });
    const result = await runImportPipeline(inputWith("2 dl fløte"), deps);

    expect(result.outcome).toBe("halted");
    expect(result.haltedAt).toBe("standardize");
    const last = savedCandidates.at(-1);
    expect(last?.status).toBe("extracted");
    expect(last?.lastError).toContain("Mengde-kryssjekk");
  });

  it("stopper når en kildemengde i cups er falt bort eller linjen mangler (#609)", async () => {
    const lines = [
      "1 cup (200 g) red lentils",
      "½ cup vegetable oil (sunflower or corn oil) for frying",
      "salt etter smak",
    ];
    const [lentils] = VALID_RECIPE.ingredients;
    const run = async (rest: object[]) => {
      const client = stubClient({
        "recipe-extraction": () => JSON.stringify({ ...VALID_EXTRACT, ingredientLines: lines }),
        "recipe-standardization": () =>
          JSON.stringify({ ...VALID_RECIPE, ingredients: [lentils, ...rest] }),
      });
      const { deps, savedCandidates } = memoryDeps({ client });
      const result = await runImportPipeline(inputWith(...lines), deps);
      return { result, error: savedCandidates.at(-1)?.lastError };
    };
    const oil = { ingredientId: "ing-solsikkeolje", note: "til steking", sourceLines: [lines[1]] };
    const salt = { ingredientId: "ing-salt", unspecifiedQuantity: true, sourceLines: [lines[2]] };

    const lost = await run([{ ...oil, unspecifiedQuantity: true }, salt]);
    expect(lost.result.haltedAt).toBe("standardize");
    expect(lost.error).toContain("½ cup vegetable oil");
    expect(lost.error).not.toContain("salt etter smak");

    const dropped = await run([salt]);
    expect(dropped.result.haltedAt).toBe("standardize");
    expect(dropped.error).toContain("½ cup vegetable oil");

    const kept = await run([
      {
        ...oil,
        displayQuantity: 118,
        displayUnit: "ml",
        canonicalQuantity: 118,
        canonicalUnit: "ml",
      },
      salt,
    ]);
    expect(kept.result.haltedAt).not.toBe("standardize");
    expect(kept.result.recipe?.ingredients[1]?.sourceLines).toEqual([lines[1]]);
  });

  it("stopper når linjen ikke har høyeste verdi i kildens intervall (#616)", async () => {
    const milk = "2–3 tbsp milk (optional)";
    const run = async (tablespoons: number) => {
      const line = {
        ingredientId: "ing-melk",
        displayQuantity: tablespoons,
        displayUnit: "ss",
        canonicalQuantity: tablespoons * 15,
        canonicalUnit: "ml",
        sourceLines: [milk],
      };
      const client = stubClient({
        "recipe-extraction": () =>
          JSON.stringify({
            ...VALID_EXTRACT,
            ingredientLines: ["1 cup (200 g) red lentils", milk],
          }),
        "recipe-standardization": () =>
          JSON.stringify({ ...VALID_RECIPE, ingredients: [...VALID_RECIPE.ingredients, line] }),
      });
      const { deps, savedCandidates } = memoryDeps({ client });
      const result = await runImportPipeline(inputWith(milk), deps);
      return { result, error: savedCandidates.at(-1)?.lastError };
    };
    const lowest = await run(2);
    expect(lowest.result.haltedAt).toBe("standardize");
    // 3 ss = 45 ml: meldingen oppgir riktig verdi.
    expect(lowest.error).toContain("høyeste verdi: 3 ss");

    const highest = await run(3);
    expect(highest.result.haltedAt).not.toBe("standardize");
    // Koden legger til nedre verdi for visningen.
    expect(highest.result.recipe?.ingredients[1]).toMatchObject({
      displayQuantity: 3,
      displayQuantityMin: 2,
      canonicalQuantity: 45,
    });
  });

  it("kjent fingeravtrykk i korpus → forkastes i forfilteret uten modellkall", async () => {
    const { deps, savedCandidates, savedRejected } = memoryDeps({ corpusHasFingerprint: true });
    const result = await runImportPipeline(INPUT, deps);

    expect(result.outcome).toBe("rejected_prefilter");
    expect(result.runs).toHaveLength(0);
    expect(statusHistory(savedCandidates)).toEqual(["fetched", "rejected"]);
    expect(savedRejected[0]?.reason).toBe("duplicate_prefilter");
    expect(savedRejected[0]?.fingerprint).toBe("url:example.com/oppskrift/red-lentil-stew");
  });

  it("treff i forkastningsarkivet → forkastes i forfilteret", async () => {
    const { deps, savedRejected } = memoryDeps({ archiveHasFingerprint: true });
    const result = await runImportPipeline(INPUT, deps);

    expect(result.outcome).toBe("rejected_prefilter");
    expect(savedRejected).toHaveLength(1);
  });

  it("semantisk duplikat → rejected med arkivoppføring som peker på retten", async () => {
    const comparable = [
      {
        recipeId: "recipe-rod-linsegryte",
        title: "Rød linsegryte",
        ingredientNames: ["røde linser", "gulrot"],
      },
    ];
    const { deps, savedCandidates, savedRejected } = memoryDeps({
      comparable,
      client: stubClient({
        "recipe-dedup": () =>
          JSON.stringify({
            decision: "duplicate",
            duplicateOfRecipeId: "recipe-rod-linsegryte",
            reasoning: "Samme rett med marginale forskjeller.",
            confidence: 0.9,
          }),
      }),
    });
    const result = await runImportPipeline(INPUT, deps);

    expect(result.outcome).toBe("rejected_duplicate");
    expect(statusHistory(savedCandidates).at(-1)).toBe("rejected");
    expect(savedRejected[0]?.reason).toBe("duplicate_semantic");
    expect(savedRejected[0]?.duplicateOfRecipeId).toBe("recipe-rod-linsegryte");
    expect(savedRejected[0]?.notes).toContain("Samme rett");
  });

  it("feilet ekstraksjon stopper kandidaten i prefiltered med lastError", async () => {
    const { deps, savedCandidates } = memoryDeps({
      client: stubClient({
        "recipe-extraction": () => {
          throw new Error("leverandør utilgjengelig");
        },
      }),
    });
    const result = await runImportPipeline(INPUT, deps);

    expect(result.outcome).toBe("halted");
    expect(result.haltedAt).toBe("extract");
    expect(result.runs).toHaveLength(1);
    expect(result.runs[0]?.status).toBe("failed");
    const last = savedCandidates.at(-1);
    expect(last?.status).toBe("prefiltered");
    expect(last?.lastError).toContain("leverandør utilgjengelig");
  });

  it("ikke-oppskrift (nødutgang) forkastes rent og arkiveres (ADR 0134)", async () => {
    const { deps, savedCandidates, savedRejected } = memoryDeps({
      client: stubClient({
        "recipe-extraction": () => JSON.stringify({ error: "ingen komplett oppskrift funnet" }),
      }),
    });
    const result = await runImportPipeline(INPUT, deps);

    expect(result.outcome).toBe("rejected_not_a_recipe");
    // Kandidaten ble forkastet ved ekstraksjonen, ikke stoppet på en valideringsfeil.
    expect(statusHistory(savedCandidates)).toEqual(["fetched", "prefiltered", "rejected"]);
    expect(result.candidate.status).toBe("rejected");
    expect(result.candidate.lastError).toBeUndefined();
    // Arkivert med presis grunn + agentens begrunnelse (for sporbarhet og crawler-dedup).
    expect(savedRejected).toHaveLength(1);
    expect(savedRejected[0]?.reason).toBe("not_a_recipe");
    expect(savedRejected[0]?.notes).toBe("ingen komplett oppskrift funnet");
    expect(savedRejected[0]?.fingerprint).toBe(result.candidate.fingerprint);
    // Extract-runen er fortsatt sporet (needs_review-kjøring), men ingen videre steg kjørte.
    expect(result.runs).toHaveLength(1);
  });

  it("usikker dedup (needs_review) stopper kandidaten i parsed til manuell vurdering", async () => {
    const { deps, savedCandidates } = memoryDeps({
      client: stubClient({
        "recipe-dedup": () =>
          JSON.stringify({
            decision: "needs_review",
            reasoning: "Likt navn, men uklart om formatet er det samme.",
            confidence: 0.4,
          }),
      }),
    });
    const result = await runImportPipeline(INPUT, deps);

    expect(result.outcome).toBe("halted");
    expect(result.haltedAt).toBe("dedup");
    const last = savedCandidates.at(-1);
    expect(last?.status).toBe("parsed");
    expect(last?.lastError).toContain("usikker");
  });
});
