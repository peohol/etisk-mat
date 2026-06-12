import { describe, expect, it } from "vitest";
import type { RecipeCandidate, RejectedCandidate } from "@etisk-mat/domain";
import { createStubModelClient } from "@etisk-mat/agents";
import type { ModelRequest } from "@etisk-mat/agents";
import {
  runImportPipeline,
  type CorpusPort,
  type ImportPipelineDeps,
} from "./importPipeline";

const TS = "2026-06-12T10:00:00.000Z";
const fixedNow = () => new Date(TS);

const INPUT = {
  sourceRecordId: "src-godkjent-domene",
  sourceUrl: "https://www.example.com/oppskrift/red-lentil-stew/",
  rawSourceContent: "<html><h1>Red Lentil Stew</h1>1 cup red lentils ...</html>",
};

const VALID_EXTRACT = {
  title: "Red Lentil Stew",
  language: "en",
  ingredientLines: ["1 cup red lentils", "2 carrots, diced"],
  steps: ["Rinse the lentils.", "Simmer for 20 minutes."],
  servings: 4,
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
      displayQuantity: 200,
      displayUnit: "g",
      canonicalQuantity: 200,
      canonicalUnit: "g",
      condition: "tørket",
    },
  ],
  steps: ["Skyll linsene.", "La småkoke i 20 minutter."],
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

function memoryDeps(options: {
  client?: ImportPipelineDeps["client"];
  archiveHasFingerprint?: boolean;
  corpusHasFingerprint?: boolean;
  comparable?: Awaited<ReturnType<CorpusPort["findComparableRecipes"]>>;
} = {}) {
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
