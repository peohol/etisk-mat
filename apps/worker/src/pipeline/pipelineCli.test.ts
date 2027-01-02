import { existsSync } from "node:fs";
import { mkdtemp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  lineEdibleWeight,
  PORTION_REFERENCE_VERSION,
  Recipe,
  recipeInstructionTexts,
  type RecipePortions,
  ReviewResolution,
  SourceRecord,
} from "@etisk-mat/domain";
import { handleStart, handleStatus, handleSubmit } from "./pipelineCli";
import { handleApplyReviewIssues, staticResolutionsPort } from "./applyReviewIssuesCli";
import { handleOrderedReruns } from "./orderedRerunsCli";
import { handleSetPortions } from "./setPortionsCli";
import {
  listCandidates,
  listImportedRecipes,
  loadCandidate,
  loadReviewIssues,
  saveImportedRecipe,
  saveReviewIssues,
} from "./fileStores";

const TS = "2026-06-12T12:00:00.000Z";

/** Test-kilde som passerer ADR 0051-gaten (testen skal ikke avhenge av det reelle registeret). */
const TEST_SOURCE_RECORD = SourceRecord.parse({
  id: "src-godkjent-domene",
  title: "Godkjent testdomene",
  sourceType: "manual_entry",
  publisher: "Test-utgiver",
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

// Hermetisk ernæringsbevis (testen skal ikke avhenge av Matvaretabellen-fixturen).
const NUTRITION_EVIDENCE = [
  {
    id: "ev-test-rode-linser-kcal",
    subjectType: "ingredient" as const,
    subjectId: "ing-mvt-rode-linser",
    claim: "Energi: 116 kcal per 100 g",
    dimension: "health" as const,
    value: 116,
    valueUnit: "kcal" as const,
    valueBasis: "per_100g" as const,
    source: {
      id: "srcm-test-rode-linser",
      sourceRecordId: "src-matvaretabellen",
      sourceType: "database" as const,
      title: "Matvaretabellen",
      retrievedAt: TS,
      retrievalMethod: "api" as const,
      reliabilityTier: "high" as const,
    },
    confidence: 0.85,
    retrievedAt: TS,
  },
];

const io = () => {
  let counter = 0;
  return {
    now: () => new Date(TS),
    createId: () => `id-${(counter += 1)}`,
    modelName: "claude-code-test",
    sourceRecords: [TEST_SOURCE_RECORD],
    // Hermetisk ingredienskorpus (testen skal ikke avhenge av Matvaretabellen-fixturen).
    canonicalIngredients: [{ id: "ing-mvt-rode-linser", canonicalName: "Røde linser" }],
    nutritionEvidence: NUTRITION_EVIDENCE,
  };
};

const MATCH_CANONICALIZATION = {
  decisions: [
    {
      recipeIngredientId: "ing-rode-linser",
      decision: "match_existing",
      canonicalIngredientId: "ing-mvt-rode-linser",
      mergeConfidence: 0.95,
      mergeReason: "Samme råvare (røde linser).",
    },
  ],
};

const INBOX_ITEM = {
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
  sourceUrl: INBOX_ITEM.sourceUrl,
};

const VALID_RECIPE = {
  id: "recipe-linsegryte-med-gulrot",
  title: "Linsegryte med gulrot",
  slug: "linsegryte-med-gulrot",
  servings: 4,
  categories: { meals: ["middag"], servingRoles: ["hovedrett"], dishTypes: ["gryterett"] },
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
  source: {
    id: "src-meta-1",
    sourceType: "manual_entry",
    title: "Godkjent kilde",
    url: INBOX_ITEM.sourceUrl,
    retrievedAt: TS,
  },
  createdAt: TS,
  updatedAt: TS,
};

/** 200 g linser på fire gir omtrent 165 kcal hver, så det lave tallet må være godtatt. */
const PORTIONS: RecipePortions = {
  source: { text: "Serves 4", servings: 4 },
  review: {
    servings: 4,
    reason: "En liten gryte til brød.",
    certainty: "høy",
    accepted: { signals: ["lite energi"], reason: "Kildens antall." },
    reference: PORTION_REFERENCE_VERSION,
  },
  completeFor: [],
  servedWith: [{ side: "brod", inSource: false }],
};

const UNIQUE_DECISION = {
  decision: "unique",
  reasoning: "Ingen eksisterende rett med samme profil.",
  confidence: 0.9,
};

/** Gyldig guided-step-svar for linsegryta (1 ingredienslinje ⇒ kun posisjon 0). */
const VALID_GUIDED_STEPS = {
  steps: [
    {
      id: "g-0",
      order: 0,
      kind: "gather_ingredients",
      text: "Finn frem røde linser.",
      ingredientRefs: [{ recipeIngredientPosition: 0 }],
    },
    {
      id: "g-1",
      order: 1,
      kind: "gather_equipment",
      text: "Finn frem utstyr: kjele, dørslag og sleiv.",
      equipment: ["Kjele", "Dørslag", "Sleiv"],
    },
    {
      id: "g-2",
      order: 2,
      kind: "cook",
      text: "Skyll linsene i dørslaget og la dem småkoke i kjelen i 20 minutter.",
      equipment: ["Kjele", "Dørslag"],
      ingredientRefs: [{ recipeIngredientPosition: 0 }],
      timer: { durationSeconds: 1200, label: "Småkok linser" },
    },
  ],
  confidence: 0.5,
  status: "needs_review",
};

let baseDir: string;

async function putInbox(name: string, item: unknown): Promise<void> {
  await mkdir(path.join(baseDir, "inbox"), { recursive: true });
  await writeFile(path.join(baseDir, "inbox", name), JSON.stringify(item, null, 2), "utf8");
}

async function putResponse(candidateId: string, step: string, value: unknown): Promise<void> {
  await writeFile(
    path.join(baseDir, "work", candidateId, `${step}.response.json`),
    JSON.stringify(value, null, 2),
    "utf8",
  );
}

/** Driver hele importen + vurderingen fram til status «equipped» og returnerer kandidat-id-en. */
async function driveToEquipped(
  testIo: Parameters<typeof handleStart>[2],
  guidedSteps: unknown = VALID_GUIDED_STEPS,
): Promise<string> {
  await putInbox("linsegryte.json", INBOX_ITEM);
  await handleStart("linsegryte.json", baseDir, testIo);
  const candidateId = (await listCandidates(baseDir))[0]!.id;
  await putResponse(candidateId, "extract", VALID_EXTRACT);
  await handleSubmit(candidateId, "extract", baseDir, testIo);
  await putResponse(candidateId, "standardize", VALID_RECIPE);
  await handleSubmit(candidateId, "standardize", baseDir, testIo);
  await putResponse(candidateId, "dedup", UNIQUE_DECISION);
  await handleSubmit(candidateId, "dedup", baseDir, testIo);
  await putResponse(candidateId, "canonicalize", MATCH_CANONICALIZATION);
  await handleSubmit(candidateId, "canonicalize", baseDir, testIo);
  await handleSetPortions(baseDir, { [VALID_RECIPE.id]: PORTIONS });
  await handleSubmit(candidateId, "evidence", baseDir, testIo);
  await handleSubmit(candidateId, "score", baseDir, testIo);
  await putResponse(candidateId, "explain", {
    subjectType: "recipe",
    shortText: "Grovt anslag.",
    technicalText: "Lav confidence; flere delskårer mangler bevis.",
  });
  await handleSubmit(candidateId, "explain", baseDir, testIo);
  await putResponse(candidateId, "equip", guidedSteps);
  await handleSubmit(candidateId, "equip", baseDir, testIo);
  return candidateId;
}

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "pipeline-cli-"));
});

describe("pipeline-CLI (fil-håndtrykket, ADR 0053)", () => {
  it("hele import-løypa: start → extract → standardize → dedup → importert", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);

    const started = await handleStart("linsegryte.json", baseDir, testIo);
    expect(started.ok).toBe(true);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("prefiltered");
    // Innboks-fila er arkivert i arbeidsmappa og fjernet fra inbox/.
    expect(await readdir(path.join(baseDir, "inbox"))).toEqual([]);
    const promptText = await readFile(
      path.join(baseDir, "work", candidateId, "extract.prompt.md"),
      "utf8",
    );
    expect(promptText).toContain("recipe-extraction@");
    expect(promptText).toContain(INBOX_ITEM.sourceUrl);

    await putResponse(candidateId, "extract", VALID_EXTRACT);
    const extracted = await handleSubmit(candidateId, "extract", baseDir, testIo);
    expect(extracted.ok).toBe(true);
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("extracted");

    await putResponse(candidateId, "standardize", VALID_RECIPE);
    const standardized = await handleSubmit(candidateId, "standardize", baseDir, testIo);
    expect(standardized.ok).toBe(true);
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("parsed");
    const dedupPrompt = await readFile(
      path.join(baseDir, "work", candidateId, "dedup.prompt.md"),
      "utf8",
    );
    expect(dedupPrompt).toContain("Linsegryte med gulrot");

    await putResponse(candidateId, "dedup", UNIQUE_DECISION);
    const deduped = await handleSubmit(candidateId, "dedup", baseDir, testIo);
    expect(deduped.ok).toBe(true);
    expect(deduped.message).toContain("IMPORTERT");
    // Dedup-suksess skriver kanoniserings-prompten for neste steg.
    const canonPrompt = await readFile(
      path.join(baseDir, "work", candidateId, "canonicalize.prompt.md"),
      "utf8",
    );
    expect(canonPrompt).toContain("ing-rode-linser");
    expect(canonPrompt).toContain("ing-mvt-rode-linser: Røde linser");

    await putResponse(candidateId, "canonicalize", MATCH_CANONICALIZATION);
    const canonicalized = await handleSubmit(candidateId, "canonicalize", baseDir, testIo);
    expect(canonicalized.ok).toBe(true);
    expect(canonicalized.message).toContain("1 matchet eksisterende");

    const final = await loadCandidate(baseDir, candidateId);
    expect(final.status).toBe("canonicalized");
    expect(final.provenanceRunIds).toHaveLength(4);
    // Importert utkast + fire ProvenanceRun-filer er skrevet, og oppskriften peker nå på den
    // kanoniske ingrediensen (både arbeidskopien og det importerte utkastet).
    expect(await readdir(path.join(baseDir, "recipes"))).toEqual([
      "recipe-linsegryte-med-gulrot.json",
    ]);
    expect((await readdir(path.join(baseDir, "runs"))).length).toBe(4);
    const workRecipe = Recipe.parse(
      JSON.parse(await readFile(path.join(baseDir, "work", candidateId, "recipe.json"), "utf8")),
    );
    expect(workRecipe.ingredients[0]?.ingredientId).toBe("ing-mvt-rode-linser");
    const imported = JSON.parse(
      await readFile(path.join(baseDir, "recipes", "recipe-linsegryte-med-gulrot.json"), "utf8"),
    ) as { recipe: unknown };
    expect(Recipe.parse(imported.recipe).ingredients[0]?.ingredientId).toBe("ing-mvt-rode-linser");
    // Ingen nye utkast ved ren match.
    expect(await readdir(path.join(baseDir, "ingredients"))).toEqual([]);

    // Bevisinnsamling (deterministisk, ingen svar-fil): gulrot/linser dekkes av Matvaretabellen.
    const evidence = await handleSubmit(candidateId, "evidence", baseDir, testIo);
    expect(evidence.ok).toBe(true);
    expect(evidence.message).toContain("1/1 ingredienser dekket");
    const gathered = await loadCandidate(baseDir, candidateId);
    expect(gathered.status).toBe("evidence_gathered");
    expect(gathered.provenanceRunIds).toHaveLength(5);
    expect((await readdir(path.join(baseDir, "runs"))).length).toBe(5);
    const report = JSON.parse(
      await readFile(path.join(baseDir, "evidence", `${candidateId}.json`), "utf8"),
    ) as {
      coveredCount: number;
      gapCount: number;
      coverage: { ingredientId: string; covered: boolean; evidenceIds: string[] }[];
    };
    expect(report.coveredCount).toBe(1);
    expect(report.gapCount).toBe(0);
    expect(report.coverage[0]?.ingredientId).toBe("ing-mvt-rode-linser");
    expect(report.coverage[0]?.evidenceIds).toContain("ev-test-rode-linser-kcal");
  });

  it("evidence: substansiell ingrediens uten kjernedata PARKERER retten (fullstendighets-gaten, ADR 0089)", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    await putResponse(candidateId, "extract", VALID_EXTRACT);
    await handleSubmit(candidateId, "extract", baseDir, testIo);
    await putResponse(candidateId, "standardize", VALID_RECIPE);
    await handleSubmit(candidateId, "standardize", baseDir, testIo);
    await putResponse(candidateId, "dedup", UNIQUE_DECISION);
    await handleSubmit(candidateId, "dedup", baseDir, testIo);
    // create_new beholder id-en ing-rode-linser, som IKKE har ernæringsbevis (kun ing-mvt-* har) og
    // ikke miljøbevis. Den er den ENESTE substansielle linjen (200 g) ⇒ retten kan ikke gi NOEN
    // delskår ⇒ levedyktighets-gaten (ADR 0093) holder den tilbake (ingen påstand uten kilde).
    await putResponse(candidateId, "canonicalize", {
      decisions: [
        {
          recipeIngredientId: "ing-rode-linser",
          decision: "create_new",
          proposedNameNb: "røde linser",
          categories: ["belgfrukt"],
          mergeConfidence: 0.9,
          mergeReason: "Ingen eksisterende kandidat dekker råvaren.",
        },
      ],
    });
    await handleSubmit(candidateId, "canonicalize", baseDir, testIo);

    const evidence = await handleSubmit(candidateId, "evidence", baseDir, testIo);
    // Hold-tilbake er et FORVENTET, gyldig utfall (ikke en valideringsstopp) ⇒ ok=true.
    expect(evidence.ok).toBe(true);
    expect(evidence.message).toContain("HOLDT TILBAKE");
    expect(evidence.message).toContain("ufullstendige ingredienser");
    expect(evidence.message).toContain("Røde linser mangler næringsdata (tom ingrediensside)");
    expect(evidence.message).toContain("blocked_on_ingredients");
    const parked = await loadCandidate(baseDir, candidateId);
    expect(parked.status).toBe("blocked_on_ingredients");
    expect(parked.lastError).toContain("HOLDT TILBAKE");
    // Ingen dekningsrapport skrives når retten holdes tilbake (den kom aldri til bevisinnsamlingen).
    const { existsSync } = await import("node:fs");
    expect(existsSync(path.join(baseDir, "evidence", `${candidateId}.json`))).toBe(false);
  });

  it("vekten på en boks er ukjent når bare kildens fremgangsmåte sier at væsken helles av (#1078)", async () => {
    const source = "1 can (15 oz) lentils";
    const testIo = io();
    await putInbox("linsegryte.json", {
      ...INBOX_ITEM,
      rawSourceContent: `<h1>Red Lentil Stew</h1><p>Serves <b>4</b></p>${source}. Simmer for 20 minutes.`,
    });
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    const grams = { displayQuantity: 425, canonicalQuantity: 425 };
    const [line] = VALID_RECIPE.ingredients;
    const answers = [
      ["extract", { ...VALID_EXTRACT, ingredientLines: [source] }],
      [
        "standardize",
        {
          ...VALID_RECIPE,
          ingredients: [{ ...line, ...grams, sourceLines: [source], condition: "hermetisert" }],
          steps: ["La linsene småkoke i 20 minutter."],
        },
      ],
      ["dedup", UNIQUE_DECISION],
      ["canonicalize", MATCH_CANONICALIZATION],
    ] as const;
    for (const [step, answer] of answers) {
      await putResponse(candidateId, step, answer);
      expect(await handleSubmit(candidateId, step, baseDir, testIo)).toMatchObject({ ok: true });
    }
    await handleSubmit(candidateId, "evidence", baseDir, testIo);

    const read = async (file: string) =>
      JSON.parse(await readFile(path.join(baseDir, file), "utf8"));
    const saved = [
      Recipe.parse(await read(`work/${candidateId}/recipe.json`)),
      Recipe.parse((await read(`recipes/${VALID_RECIPE.id}.json`)).recipe),
    ];
    for (const recipe of saved) {
      expect(recipe.ingredients[0]).toMatchObject({ ...grams, weightWithLiquid: true });
      expect(lineEdibleWeight(recipe.ingredients[0]!, {})).toEqual({ basis: "gross" });
    }
  });

  it("evidence: feil status avvises med veiledning", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    const wrong = await handleSubmit(candidateId, "evidence", baseDir, testIo);
    expect(wrong.ok).toBe(false);
    expect(wrong.message).toContain("krever «canonicalized»");
  });

  it("mal uten mengder: canonicalized → needs_review → set_quantity → requeue → skår → normalt utfall (ADR 0163/0164)", async () => {
    // En 100 %-uspesifisert «komponer selv»-mal (jf. «Stekt ris», Fase A-funn #3): begge linjene er
    // «etter smak». Bevissteget skal rute den til INNHOLDS-review (needs_review) med «uklar mengde»-
    // blockere – IKKE til datautfyllings-køen (blocked_on_ingredients), som fill-in aldri kan tømme.
    const testIo = { ...io(), nutritionEvidence: undefined }; // ekte Matvaretabellen-bevis ⇒ skår finnes
    const templateExtract = {
      title: "Linsestuing (komponer selv)",
      language: "nb",
      ingredientLines: ["røde linser etter smak", "salt etter smak"],
      steps: ["Kok linsene møre.", "Smak til med salt."],
      servings: 4,
      servingsText: "Serves 4",
      sourceUrl: INBOX_ITEM.sourceUrl,
    };
    const templateRecipe = {
      id: "recipe-linsestuing-mal",
      title: "Linsestuing",
      slug: "linsestuing-mal",
      servings: 4,
      categories: { meals: ["middag"], servingRoles: ["hovedrett"], dishTypes: ["gryterett"] },
      ingredients: [
        { ingredientId: "ing-rode-linser", unspecifiedQuantity: true, note: "etter smak" },
        { ingredientId: "ing-salt", unspecifiedQuantity: true, note: "etter smak" },
      ],
      steps: ["Kok linsene møre.", "Smak til med salt."],
      source: {
        id: "src-meta-mal",
        sourceType: "manual_entry",
        title: "Godkjent kilde",
        url: INBOX_ITEM.sourceUrl,
        retrievedAt: TS,
      },
      createdAt: TS,
      updatedAt: TS,
    };
    const templateCanonicalization = {
      decisions: [
        {
          recipeIngredientId: "ing-rode-linser",
          decision: "match_existing",
          canonicalIngredientId: "ing-mvt-rode-linser",
          mergeConfidence: 0.95,
          mergeReason: "Samme råvare (røde linser).",
        },
        {
          recipeIngredientId: "ing-salt",
          decision: "create_new",
          proposedNameNb: "salt",
          categories: ["krydder_urter"],
          mergeConfidence: 0.9,
          mergeReason: "Ingen eksisterende kandidat dekker salt.",
        },
      ],
    };
    const templateGuidedSteps = {
      steps: [
        {
          id: "g-0",
          order: 0,
          kind: "gather_ingredients",
          text: "Finn frem røde linser og salt.",
          ingredientRefs: [{ recipeIngredientPosition: 0 }, { recipeIngredientPosition: 1 }],
        },
        {
          id: "g-1",
          order: 1,
          kind: "gather_equipment",
          text: "Finn frem utstyr: kjele og sleiv.",
          equipment: ["Kjele", "Sleiv"],
        },
        {
          id: "g-2",
          order: 2,
          kind: "cook",
          text: "Kok linsene møre i kjelen, og smak til med salt.",
          equipment: ["Kjele"],
          ingredientRefs: [{ recipeIngredientPosition: 0 }, { recipeIngredientPosition: 1 }],
        },
      ],
      confidence: 0.5,
      status: "needs_review",
    };

    await putInbox("mal.json", INBOX_ITEM);
    await handleStart("mal.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    await putResponse(candidateId, "extract", templateExtract);
    await handleSubmit(candidateId, "extract", baseDir, testIo);
    await putResponse(candidateId, "standardize", templateRecipe);
    await handleSubmit(candidateId, "standardize", baseDir, testIo);
    await putResponse(candidateId, "dedup", UNIQUE_DECISION);
    await handleSubmit(candidateId, "dedup", baseDir, testIo);
    await putResponse(candidateId, "canonicalize", templateCanonicalization);
    await handleSubmit(candidateId, "canonicalize", baseDir, testIo);
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("canonicalized");

    // Bevissteget RUTER mala til needs_review (ikke blocked_on_ingredients) – forventet, gyldig utfall.
    const evidence = await handleSubmit(candidateId, "evidence", baseDir, testIo);
    expect(evidence.ok).toBe(true);
    expect(evidence.message).toContain("TIL MANUELL VURDERING (needs_review)");
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("needs_review");
    // Ingen dekningsrapport/skårer ennå – bevis/skåring er aldri kjørt.
    const { existsSync } = await import("node:fs");
    expect(existsSync(path.join(baseDir, "evidence", `${candidateId}.json`))).toBe(false);
    expect(existsSync(path.join(baseDir, "scores", `${candidateId}.json`))).toBe(false);

    // Issue-artefaktet: én «uklar mengde»-blocker per uspesifisert linje.
    const issues = await loadReviewIssues(baseDir, candidateId);
    const illDefined = issues.filter((i) => i.kind === "ill_defined_quantity");
    expect(illDefined).toHaveLength(2);
    expect(illDefined.every((i) => i.severity === "blocker")).toBe(true);

    // Admin setter mengder på BEGGE linjer (set_quantity ⇒ requeue for re-skåring).
    const resolutions = illDefined.map((issue, i) =>
      ReviewResolution.parse({
        id: `res-${issue.id}`,
        issueId: issue.id,
        action: "set_quantity",
        structuredPayload: { displayQuantity: i === 0 ? 200 : 5, displayUnit: "g" },
        createdAt: TS,
        updatedAt: TS,
      }),
    );
    const applied = await handleApplyReviewIssues(baseDir, {
      now: () => new Date(TS),
      resolutions: staticResolutionsPort(resolutions),
    });
    expect(applied.ok).toBe(true);
    expect(applied.message).toContain("Re-inntatt for ny kjøring (requeue)");
    // Re-inntatt: needs_review → evidence_gathered, klar for skåring for FØRSTE gang.
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("evidence_gathered");
    // Arbeidskopien er synket med de nye mengdene (ellers ville skåringen brukt den utdaterte mala).
    const workRecipe = Recipe.parse(
      JSON.parse(await readFile(path.join(baseDir, "work", candidateId, "recipe.json"), "utf8")),
    );
    expect(workRecipe.ingredients[0]?.unspecifiedQuantity).toBeUndefined();
    expect(workRecipe.ingredients[0]?.canonicalQuantity).toBe(200);

    // Skåring gir nå minst én kildebelagt delskår.
    const scored = await handleSubmit(candidateId, "score", baseDir, testIo);
    expect(scored.ok).toBe(true);
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("scored");
    const savedScores = JSON.parse(
      await readFile(path.join(baseDir, "scores", `${candidateId}.json`), "utf8"),
    ) as { scores: { dimension: string }[] };
    expect(savedScores.scores.length).toBeGreaterThan(0);

    // Resten av løypa kjører som normalt til et vanlig review-utfall (aldri «stuck»).
    await putResponse(candidateId, "explain", {
      subjectType: "recipe",
      shortText: "Grovt anslag.",
      technicalText: "Lav confidence; flere delskårer mangler bevis.",
    });
    await handleSubmit(candidateId, "explain", baseDir, testIo);
    await putResponse(candidateId, "equip", templateGuidedSteps);
    await handleSubmit(candidateId, "equip", baseDir, testIo);
    await putResponse(candidateId, "review", {
      status: "pass_with_warnings",
      noncriticalFindings: [
        { category: "skjult_usikkerhet", detail: "Helse dekker få delskårer; ærlig oppgitt." },
      ],
    });
    const reviewed = await handleSubmit(candidateId, "review", baseDir, testIo);
    expect(reviewed.ok).toBe(true);
    const finalStatus = (await loadCandidate(baseDir, candidateId)).status;
    expect(["published", "needs_review"]).toContain(finalStatus);
  });

  it("score: deterministisk skåring gir en kildebelagt helseskår (ADR 0061)", async () => {
    // Bruk EKTE Matvaretabellen-bevis (ikke den minimale kcal-fixturen) så helseprofilen fylles.
    const testIo = { ...io(), nutritionEvidence: undefined };
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    await putResponse(candidateId, "extract", VALID_EXTRACT);
    await handleSubmit(candidateId, "extract", baseDir, testIo);
    await putResponse(candidateId, "standardize", VALID_RECIPE);
    await handleSubmit(candidateId, "standardize", baseDir, testIo);
    await putResponse(candidateId, "dedup", UNIQUE_DECISION);
    await handleSubmit(candidateId, "dedup", baseDir, testIo);
    await putResponse(candidateId, "canonicalize", MATCH_CANONICALIZATION);
    await handleSubmit(candidateId, "canonicalize", baseDir, testIo);
    await handleSubmit(candidateId, "evidence", baseDir, testIo);

    const scored = await handleSubmit(candidateId, "score", baseDir, testIo);
    expect(scored.ok).toBe(true);
    expect(scored.message).toContain("Skåring godkjent");
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("scored");

    const saved = JSON.parse(
      await readFile(path.join(baseDir, "scores", `${candidateId}.json`), "utf8"),
    ) as {
      scores: { dimension: string; value: number; confidence: number; isExampleData: boolean }[];
    };
    const health = saved.scores.find((s) => s.dimension === "health");
    expect(health).toBeDefined();
    expect(health?.value).toBeGreaterThan(0);
    // Kildebelagt (Matvaretabellen) – ikke eksempeldata.
    expect(health?.isExampleData).toBe(false);
  });

  it("score: feil status avvises med veiledning", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    const wrong = await handleSubmit(candidateId, "score", baseDir, testIo);
    expect(wrong.ok).toBe(false);
    expect(wrong.message).toContain("krever «evidence_gathered»");
  });

  it("explain: KI-forklaring av skåringsgrunnlaget gir «explained» (ADR 0063)", async () => {
    const testIo = { ...io(), nutritionEvidence: undefined }; // ekte bevis ⇒ helseskår finnes
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    await putResponse(candidateId, "extract", VALID_EXTRACT);
    await handleSubmit(candidateId, "extract", baseDir, testIo);
    await putResponse(candidateId, "standardize", VALID_RECIPE);
    await handleSubmit(candidateId, "standardize", baseDir, testIo);
    await putResponse(candidateId, "dedup", UNIQUE_DECISION);
    await handleSubmit(candidateId, "dedup", baseDir, testIo);
    await putResponse(candidateId, "canonicalize", MATCH_CANONICALIZATION);
    await handleSubmit(candidateId, "canonicalize", baseDir, testIo);
    await handleSubmit(candidateId, "evidence", baseDir, testIo);
    const scored = await handleSubmit(candidateId, "score", baseDir, testIo);
    expect(scored.ok).toBe(true);

    // Skåre-suksess skrev forklarings-prompten med grunnlaget.
    const prompt = await readFile(
      path.join(baseDir, "work", candidateId, "explain.prompt.md"),
      "utf8",
    );
    expect(prompt).toContain("Vurderingsgrunnlag");
    expect(prompt).toContain("health");

    await putResponse(candidateId, "explain", {
      subjectType: "recipe",
      shortText: "Grovt anslag for helse; lav sikkerhet pga. ufullstendige data.",
      technicalText: "health-recipe@1.0.0 med lav confidence; flere delskårer mangler bevis.",
      caveats: ["Grovt estimat."],
    });
    const explained = await handleSubmit(candidateId, "explain", baseDir, testIo);
    expect(explained.ok).toBe(true);
    expect(explained.message).toContain("Forklaring godkjent");
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("explained");

    const saved = JSON.parse(
      await readFile(path.join(baseDir, "explanations", `${candidateId}.json`), "utf8"),
    ) as { explanation: { subjectType: string; shortText: string; technicalText: string } };
    expect(saved.explanation.subjectType).toBe("recipe");
    expect(saved.explanation.shortText.length).toBeGreaterThan(0);
    expect(saved.explanation.technicalText.length).toBeGreaterThan(0);
  });

  it("explain: feil status avvises med veiledning", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    const wrong = await handleSubmit(candidateId, "explain", baseDir, testIo);
    expect(wrong.ok).toBe(false);
    expect(wrong.message).toContain("krever «scored»");
  });

  it("explain: manglende skåre-artefakt stopper i stedet for å late som «ingen skår» (Codex P2)", async () => {
    const testIo = { ...io(), nutritionEvidence: undefined };
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    await putResponse(candidateId, "extract", VALID_EXTRACT);
    await handleSubmit(candidateId, "extract", baseDir, testIo);
    await putResponse(candidateId, "standardize", VALID_RECIPE);
    await handleSubmit(candidateId, "standardize", baseDir, testIo);
    await putResponse(candidateId, "dedup", UNIQUE_DECISION);
    await handleSubmit(candidateId, "dedup", baseDir, testIo);
    await putResponse(candidateId, "canonicalize", MATCH_CANONICALIZATION);
    await handleSubmit(candidateId, "canonicalize", baseDir, testIo);
    await handleSubmit(candidateId, "evidence", baseDir, testIo);
    await handleSubmit(candidateId, "score", baseDir, testIo);

    // Simuler tapt skåre-artefakt (crash mellom statusovergang og skriving).
    const { rm } = await import("node:fs/promises");
    await rm(path.join(baseDir, "scores", `${candidateId}.json`));

    await putResponse(candidateId, "explain", {
      subjectType: "recipe",
      shortText: "x",
      technicalText: "y",
    });
    const result = await handleSubmit(candidateId, "explain", baseDir, testIo);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Skåre-artefakten mangler");
    // Kandidaten skal IKKE ha avansert til explained.
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("scored");
  });

  it("equip: KI-utstyrssteg gir «equipped» med utledet utstyrsliste (ADR 0064)", async () => {
    const testIo = { ...io(), nutritionEvidence: undefined }; // ekte bevis ⇒ helseskår finnes
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    await putResponse(candidateId, "extract", VALID_EXTRACT);
    await handleSubmit(candidateId, "extract", baseDir, testIo);
    await putResponse(candidateId, "standardize", VALID_RECIPE);
    await handleSubmit(candidateId, "standardize", baseDir, testIo);
    await putResponse(candidateId, "dedup", UNIQUE_DECISION);
    await handleSubmit(candidateId, "dedup", baseDir, testIo);
    await putResponse(candidateId, "canonicalize", MATCH_CANONICALIZATION);
    await handleSubmit(candidateId, "canonicalize", baseDir, testIo);
    await handleSubmit(candidateId, "evidence", baseDir, testIo);
    await handleSubmit(candidateId, "score", baseDir, testIo);
    await putResponse(candidateId, "explain", {
      subjectType: "recipe",
      shortText: "Grovt anslag.",
      technicalText: "Lav confidence; flere delskårer mangler bevis.",
    });
    const explained = await handleSubmit(candidateId, "explain", baseDir, testIo);
    expect(explained.ok).toBe(true);
    expect(explained.message).toContain("Neste: utstyr");

    // Forklarings-suksess skrev utstyrs-prompten med oppskriftsgrunnlaget (tittel og ingredienslinjene).
    const prompt = await readFile(
      path.join(baseDir, "work", candidateId, "equip.prompt.md"),
      "utf8",
    );
    expect(prompt).toContain("Linsegryte med gulrot");
    expect(prompt).toContain("## Beholdere");

    await putResponse(candidateId, "equip", VALID_GUIDED_STEPS);
    const equipped = await handleSubmit(candidateId, "equip", baseDir, testIo);
    expect(equipped.ok).toBe(true);
    expect(equipped.message).toContain("Utstyr/veiledede steg godkjent");
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("equipped");

    // Strukturerte steg lagret som artefakt.
    const saved = JSON.parse(
      await readFile(path.join(baseDir, "steps", `${candidateId}.json`), "utf8"),
    ) as { result: { steps: { kind: string }[] } };
    expect(saved.result.steps).toHaveLength(3);
    expect(saved.result.steps.some((s) => s.kind === "gather_equipment")).toBe(true);

    // Oppskriftsutkastet (arbeidskopi) fikk den deterministisk utledede utstyrslista.
    const recipeFile = JSON.parse(
      await readFile(path.join(baseDir, "work", candidateId, "recipe.json"), "utf8"),
    ) as { equipment: string[] };
    expect(recipeFile.equipment).toEqual(["Kjele", "Dørslag", "Sleiv"]);
  });

  it("equip: feil status avvises med veiledning", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    const wrong = await handleSubmit(candidateId, "equip", baseDir, testIo);
    expect(wrong.ok).toBe(false);
    expect(wrong.message).toContain("krever «explained»");
  });

  it("review: godt dekket plantebasert rett publiseres gjennom gaten (ADR 0070)", async () => {
    const testIo = { ...io(), nutritionEvidence: undefined }; // ekte helse- + miljøbevis ⇒ confidence over terskel
    const candidateId = await driveToEquipped(testIo);
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("equipped");

    // Utstyrs-suksess skrev skeptiker-prompten fra evidenspakken.
    const prompt = await readFile(
      path.join(baseDir, "work", candidateId, "review.prompt.md"),
      "utf8",
    );
    expect(prompt).toContain("Evidenspakke");
    expect(prompt).toContain("Linsegryte med gulrot");
    const { recipe } = (await listImportedRecipes(baseDir))[0]!;
    const steps = recipeInstructionTexts(recipe).map((text, index) => `${index + 1}. ${text}`);
    expect(prompt).toContain(["Fremgangsmåten slik leseren ser den:", ...steps].join("\n"));

    await putResponse(candidateId, "review", {
      status: "pass_with_warnings",
      noncriticalFindings: [
        { category: "skjult_usikkerhet", detail: "Helse dekker 2 av 5 delskårer; ærlig oppgitt." },
      ],
    });
    const reviewed = await handleSubmit(candidateId, "review", baseDir, testIo);
    expect(reviewed.ok).toBe(true);
    expect(reviewed.message).toContain("PUBLISERT");
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("published");

    const saved = JSON.parse(
      await readFile(path.join(baseDir, "reviews", `${candidateId}.json`), "utf8"),
    ) as { skepticReview: { status: string }; decision: { status: string; blockers: string[] } };
    expect(saved.skepticReview.status).toBe("pass_with_warnings");
    expect(saved.decision.status).toBe("publish");
    // Oppskriftsutkastet er publisert, med skårer påført.
    const recipeFile = JSON.parse(
      await readFile(path.join(baseDir, "work", candidateId, "recipe.json"), "utf8"),
    ) as { status: string; scores: { dimension: string }[] };
    expect(recipeFile.status).toBe("published");
    expect(recipeFile.scores.length).toBeGreaterThan(0);
  });

  it.each([
    { name: "utenfor", recipeIds: ["recipe-annen"] },
    { name: "på", recipeIds: ["recipe-annen", "recipe-linsegryte-med-gulrot"] },
  ])(
    "en ferdig oppskrift som regnes ut på nytt, blir stående $name katalogen (ADR 0157)",
    async ({ recipeIds }) => {
      const testIo = { ...io(), nutritionEvidence: undefined };
      const PASS = { status: "pass", noncriticalFindings: [] };
      const allowlist = path.join(baseDir, "live-catalog-allowlist.json");
      const listed = async () =>
        (JSON.parse(await readFile(allowlist, "utf8")) as { recipeIds: string[] }).recipeIds;

      // Første gang: den nye oppskriften føres opp.
      const candidateId = await driveToEquipped(testIo);
      await putResponse(candidateId, "review", PASS);
      await handleSubmit(candidateId, "review", baseDir, testIo);
      expect(await listed()).toEqual(["recipe-linsegryte-med-gulrot"]);

      await writeFile(allowlist, JSON.stringify({ recipeIds }), "utf8");
      const later = new Date(Date.now() + 60_000);
      await handleOrderedReruns(baseDir, {
        now: () => later,
        orders: {
          listSince: async () => [{ candidateId, requestedAt: later.toISOString() }],
        },
      });
      expect((await loadCandidate(baseDir, candidateId)).status).toBe("evidence_gathered");
      await handleSubmit(candidateId, "score", baseDir, testIo);
      await putResponse(candidateId, "explain", {
        subjectType: "recipe",
        shortText: "Grovt anslag.",
        technicalText: "Lav confidence; flere delskårer mangler bevis.",
      });
      await handleSubmit(candidateId, "explain", baseDir, testIo);
      await putResponse(candidateId, "equip", VALID_GUIDED_STEPS);
      await handleSubmit(candidateId, "equip", baseDir, testIo);
      await putResponse(candidateId, "review", PASS);
      const reviewed = await handleSubmit(candidateId, "review", baseDir, testIo);
      expect(reviewed.message).toContain("PUBLISERT");
      expect(await listed()).toEqual(recipeIds);
      // Merket gjaldt bare denne kjøringen.
      expect((await loadCandidate(baseDir, candidateId)).keepsCatalogPlacement).toBeUndefined();
    },
  );

  describe("samme publiseringsregel for alle (ADR 0193)", () => {
    // Kokesteget bruker ikke linsene (ingen ingredientRefs) ⇒ advarselen «Ubrukt ingrediens».
    const STEPS_WITH_UNUSED_INGREDIENT = {
      ...VALID_GUIDED_STEPS,
      steps: VALID_GUIDED_STEPS.steps.map((step) =>
        step.kind === "cook" ? { ...step, ingredientRefs: [] } : step,
      ),
    };
    const PASS = { status: "pass", noncriticalFindings: [] };

    it("en åpen advarsel (ikke datahull) holder retten igjen til vurdering", async () => {
      const testIo = { ...io(), nutritionEvidence: undefined };
      const candidateId = await driveToEquipped(testIo, STEPS_WITH_UNUSED_INGREDIENT);
      await putResponse(candidateId, "review", PASS);
      const reviewed = await handleSubmit(candidateId, "review", baseDir, testIo);
      expect(reviewed.message).toContain("TIL MANUELL VURDERING");
      expect(reviewed.message).toContain("Ubrukt ingrediens (linje 1)");
      expect((await loadCandidate(baseDir, candidateId)).status).toBe("needs_review");
      // Ingenting havner på den levende allowlisten.
      await expect(
        readFile(path.join(baseDir, "live-catalog-allowlist.json"), "utf8"),
      ).rejects.toThrow();
    });

    it("en avvist advarsel tas i bruk, retten kjøres på nytt og publiseres (hele løypa)", async () => {
      const testIo = { ...io(), nutritionEvidence: undefined };
      const candidateId = await driveToEquipped(testIo, STEPS_WITH_UNUSED_INGREDIENT);
      await putResponse(candidateId, "review", PASS);
      await handleSubmit(candidateId, "review", baseDir, testIo);
      expect((await loadCandidate(baseDir, candidateId)).status).toBe("needs_review");
      const warning = (await loadReviewIssues(baseDir, candidateId)).find(
        (issue) => issue.kind === "unused_ingredient",
      );
      expect(warning?.status).toBe("open");

      // Agent med kontroll avviser advarselen; kjøringen tar beslutningen i bruk.
      const applied = await handleApplyReviewIssues(baseDir, {
        now: () => new Date(TS),
        resolutions: staticResolutionsPort([
          ReviewResolution.parse({
            id: "res-dismiss",
            issueId: warning!.id,
            action: "dismiss",
            createdAt: TS,
            updatedAt: TS,
          }),
        ]),
      });
      expect(applied.message).toContain("Re-inntatt for ny kjøring (requeue)");
      expect((await loadCandidate(baseDir, candidateId)).status).toBe("evidence_gathered");

      await handleSubmit(candidateId, "score", baseDir, testIo);
      await putResponse(candidateId, "explain", {
        subjectType: "recipe",
        shortText: "Grovt anslag.",
        technicalText: "Lav confidence; flere delskårer mangler bevis.",
      });
      await handleSubmit(candidateId, "explain", baseDir, testIo);
      await putResponse(candidateId, "equip", STEPS_WITH_UNUSED_INGREDIENT);
      await handleSubmit(candidateId, "equip", baseDir, testIo);
      await putResponse(candidateId, "review", PASS);
      const reviewed = await handleSubmit(candidateId, "review", baseDir, testIo);
      expect(reviewed.message).toContain("PUBLISERT");
      const issues = await loadReviewIssues(baseDir, candidateId);
      expect(issues.find((issue) => issue.id === warning!.id)?.status).toBe("dismissed");
    });

    it("en avvisning følger ikke med når en annen ingrediens har flyttet inn på linjen", async () => {
      const testIo = { ...io(), nutritionEvidence: undefined };
      const candidateId = await driveToEquipped(testIo, STEPS_WITH_UNUSED_INGREDIENT);
      await saveReviewIssues(baseDir, candidateId, [
        {
          id: `issue-${candidateId}-unused_ingredient-line0`,
          kind: "unused_ingredient",
          severity: "warning",
          status: "dismissed",
          subjectType: "recipe_line",
          candidateId,
          ingredientId: "ing-en-annen-ingrediens",
          linePosition: 0,
          explanation: "Avvist for en annen ingrediens.",
          detectedAt: TS,
        },
      ]);
      await putResponse(candidateId, "review", PASS);
      const reviewed = await handleSubmit(candidateId, "review", baseDir, testIo);
      expect(reviewed.message).toContain("TIL MANUELL VURDERING");
    });
  });

  it("review: skeptiker-fail forkaster ikke automatisk, men holder til needs_review", async () => {
    const testIo = { ...io(), nutritionEvidence: undefined };
    const candidateId = await driveToEquipped(testIo);
    await putResponse(candidateId, "review", {
      status: "fail",
      criticalFindings: [{ category: "overtolkning", detail: "Tall mer presise enn grunnlaget." }],
      publishBlockers: ["Helseskåren overtolker et tynt grunnlag."],
    });
    const reviewed = await handleSubmit(candidateId, "review", baseDir, testIo);
    expect(reviewed.ok).toBe(true);
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("needs_review");
    // Ingen forkastning arkivert.
    const rejectedDir = path.join(baseDir, "rejected");
    const rejected = await readdir(rejectedDir).catch(() => []);
    expect(rejected).toHaveLength(0);
  });

  it("review: feil status avvises med veiledning", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    const wrong = await handleSubmit(candidateId, "review", baseDir, testIo);
    expect(wrong.ok).toBe(false);
    expect(wrong.message).toContain("krever «equipped»");
  });

  it("canonicalize: create_new skriver ingrediens-utkast og beholder id-en", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    await putResponse(candidateId, "extract", VALID_EXTRACT);
    await handleSubmit(candidateId, "extract", baseDir, testIo);
    await putResponse(candidateId, "standardize", VALID_RECIPE);
    await handleSubmit(candidateId, "standardize", baseDir, testIo);
    await putResponse(candidateId, "dedup", UNIQUE_DECISION);
    await handleSubmit(candidateId, "dedup", baseDir, testIo);

    await putResponse(candidateId, "canonicalize", {
      decisions: [
        {
          recipeIngredientId: "ing-rode-linser",
          decision: "create_new",
          proposedNameNb: "røde linser",
          categories: ["belgfrukt"],
          mergeConfidence: 0.9,
          mergeReason: "Ingen eksisterende kandidat dekker råvaren.",
          reviewFlags: ["uspesifisert sort i kilden"],
        },
      ],
    });
    const result = await handleSubmit(candidateId, "canonicalize", baseDir, testIo);
    expect(result.ok).toBe(true);
    expect(result.message).toContain("1 nye utkast");

    const draft = JSON.parse(
      await readFile(path.join(baseDir, "ingredients", "ing-rode-linser.json"), "utf8"),
    ) as {
      id: string;
      canonicalName: string;
      slug: string;
      status: string;
      isExampleData: boolean;
    };
    expect(draft.id).toBe("ing-rode-linser");
    // canonicalName får stor forbokstav ved opprettelse (proposedNameNb «røde linser» → «Røde linser»).
    expect(draft.canonicalName).toBe("Røde linser");
    expect(draft.slug).toBe("rode-linser");
    expect(draft.status).toBe("draft");
    expect(draft.isExampleData).toBe(false);
    // Forbehold (reviewFlags) reiser med utkastet som beskrivelse (Codex-review, PR #149).
    expect((draft as { description?: string }).description).toBe(
      "Kanoniseringsforbehold: uspesifisert sort i kilden.",
    );
    const workRecipe = Recipe.parse(
      JSON.parse(await readFile(path.join(baseDir, "work", candidateId, "recipe.json"), "utf8")),
    );
    expect(workRecipe.ingredients[0]?.ingredientId).toBe("ing-rode-linser");
  });

  it("canonicalize: create_new får kildebelagt masse-faktatall fra start (Matvaretabellen)", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    await putResponse(candidateId, "extract", VALID_EXTRACT);
    await handleSubmit(candidateId, "extract", baseDir, testIo);
    await putResponse(candidateId, "standardize", VALID_RECIPE);
    await handleSubmit(candidateId, "standardize", baseDir, testIo);
    await putResponse(candidateId, "dedup", UNIQUE_DECISION);
    await handleSubmit(candidateId, "dedup", baseDir, testIo);

    // Det FORESLÅTTE navnet styrer det deterministiske masse-faktatall-oppslaget (Matvaretabellen
    // primær). «Rapsolje» har «1 dl = 90 g» ⇒ tetthet 0,90 g/ml.
    await putResponse(candidateId, "canonicalize", {
      decisions: [
        {
          recipeIngredientId: "ing-rode-linser",
          decision: "create_new",
          proposedNameNb: "Rapsolje",
          categories: ["fett_olje"],
          mergeConfidence: 0.9,
          mergeReason: "Ny råvare.",
          reviewFlags: [],
        },
      ],
    });
    const result = await handleSubmit(candidateId, "canonicalize", baseDir, testIo);
    expect(result.ok).toBe(true);

    // Verdien er satt på utkastet fra start.
    const draft = JSON.parse(
      await readFile(path.join(baseDir, "ingredients", "ing-rode-linser.json"), "utf8"),
    ) as { densityGramPerMl?: number };
    expect(draft.densityGramPerMl).toBe(0.9);

    // Belegget (bevis + attributt-provenance) er persistert og peker på Matvaretabellen.
    const massFacts = JSON.parse(
      await readFile(path.join(baseDir, "mass-facts", "ing-rode-linser.json"), "utf8"),
    ) as {
      evidence: { source: { sourceRecordId?: string } }[];
      attributeProvenance: { attribute: string; value?: number }[];
    };
    const densityAttr = massFacts.attributeProvenance.find(
      (a) => a.attribute === "densityGramPerMl",
    );
    expect(densityAttr?.value).toBe(0.9);
    expect(massFacts.evidence[0]?.source.sourceRecordId).toBe("src-matvaretabellen");
  });

  it("canonicalize: deterministiske låser stopper ukjente referanser og kandidat-id-er", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    await putResponse(candidateId, "extract", VALID_EXTRACT);
    await handleSubmit(candidateId, "extract", baseDir, testIo);
    await putResponse(candidateId, "standardize", VALID_RECIPE);
    await handleSubmit(candidateId, "standardize", baseDir, testIo);
    await putResponse(candidateId, "dedup", UNIQUE_DECISION);
    await handleSubmit(candidateId, "dedup", baseDir, testIo);

    // Modellen «finner på» en kandidat-id som ikke står i listen.
    await putResponse(candidateId, "canonicalize", {
      decisions: [
        {
          recipeIngredientId: "ing-rode-linser",
          decision: "match_existing",
          canonicalIngredientId: "ing-funnet-paa",
          mergeConfidence: 0.95,
          mergeReason: "Feilaktig match.",
        },
      ],
    });
    const invented = await handleSubmit(candidateId, "canonicalize", baseDir, testIo);
    expect(invented.ok).toBe(false);
    expect(invented.message).toContain("ukjent kandidat");
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("deduped");

    // Avgjørelse for en referanse som ikke finnes i oppskriften.
    await putResponse(candidateId, "canonicalize", {
      decisions: [
        { ...MATCH_CANONICALIZATION.decisions[0] },
        {
          recipeIngredientId: "ing-ukjent",
          decision: "create_new",
          proposedNameNb: "ukjent",
          categories: ["annet"],
          mergeConfidence: 0.9,
          mergeReason: "Finnes ikke.",
        },
      ],
    });
    const extra = await handleSubmit(candidateId, "canonicalize", baseDir, testIo);
    expect(extra.ok).toBe(false);
    expect(extra.message).toContain("ukjent referanse");
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("deduped");
    // Ingen utkast skal være skrevet av de stoppede forsøkene.
    expect(await readdir(path.join(baseDir, "ingredients"))).toEqual([]);

    // Korrekt svar går gjennom etterpå.
    await putResponse(candidateId, "canonicalize", MATCH_CANONICALIZATION);
    const retried = await handleSubmit(candidateId, "canonicalize", baseDir, testIo);
    expect(retried.ok).toBe(true);
  });

  it("canonicalize: manglende svar-fil gir veiledning og (re)genererer prompten", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    await putResponse(candidateId, "extract", VALID_EXTRACT);
    await handleSubmit(candidateId, "extract", baseDir, testIo);
    await putResponse(candidateId, "standardize", VALID_RECIPE);
    await handleSubmit(candidateId, "standardize", baseDir, testIo);
    await putResponse(candidateId, "dedup", UNIQUE_DECISION);
    await handleSubmit(candidateId, "dedup", baseDir, testIo);

    // Slett prompten (simulerer kandidater som ble deduped FØR steget fantes, f.eks. lasagnen).
    const { rm } = await import("node:fs/promises");
    await rm(path.join(baseDir, "work", candidateId, "canonicalize.prompt.md"));

    const missing = await handleSubmit(candidateId, "canonicalize", baseDir, testIo);
    expect(missing.ok).toBe(false);
    expect(missing.message).toContain("Svar-filen mangler");
    // Prompten er regenerert.
    await expect(
      readFile(path.join(baseDir, "work", candidateId, "canonicalize.prompt.md"), "utf8"),
    ).resolves.toContain("ing-rode-linser");
  });

  it("ugyldig svar gir stopp med valideringsfeil, og nytt forsøk går gjennom", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;

    // Modellen «byttet» kilde-URL → provenance-låsen skal stoppe svaret.
    await putResponse(candidateId, "extract", {
      ...VALID_EXTRACT,
      sourceUrl: "https://example.com/en-annen-side",
    });
    const failed = await handleSubmit(candidateId, "extract", baseDir, testIo);
    expect(failed.ok).toBe(false);
    expect(failed.message).toContain("sourceUrl");
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("prefiltered");

    await putResponse(candidateId, "extract", VALID_EXTRACT);
    const retried = await handleSubmit(candidateId, "extract", baseDir, testIo);
    expect(retried.ok).toBe(true);
    const recovered = await loadCandidate(baseDir, candidateId);
    expect(recovered.status).toBe("extracted");
    // Codex P2: vellykket overgang skal nullstille gammel lastError fra det stoppede forsøket.
    expect(recovered.lastError).toBeUndefined();
  });

  it("kildepolicy-gaten avviser start når kilden ikke er godkjent for recipe (ADR 0051)", async () => {
    await putInbox("linsegryte.json", INBOX_ITEM);

    // Ukjent kilde (tomt register).
    const unknown = await handleStart("linsegryte.json", baseDir, { ...io(), sourceRecords: [] });
    expect(unknown.ok).toBe(false);
    expect(unknown.message).toContain("finnes ikke i kilderegisteret");

    // Kjent, men ikke godkjent kilde.
    const candidateOnly = SourceRecord.parse({
      ...TEST_SOURCE_RECORD,
      approvalStatus: "candidate",
      allowedUse: "unknown",
      allowedForDimensions: [],
      license: undefined,
    });
    const notApproved = await handleStart("linsegryte.json", baseDir, {
      ...io(),
      sourceRecords: [candidateOnly],
    });
    expect(notApproved.ok).toBe(false);
    expect(notApproved.message).toContain("ikke godkjent");

    // URL utenfor registeroppføringens domene.
    await putInbox("fremmed.json", { ...INBOX_ITEM, sourceUrl: "https://www.other.com/x" });
    const wrongHost = await handleStart("fremmed.json", baseDir, io());
    expect(wrongHost.ok).toBe(false);
    expect(wrongHost.message).toContain("domene");

    // Ingen kandidat er opprettet, og innboks-filene ligger urørt.
    expect(await listCandidates(baseDir)).toEqual([]);
    expect((await readdir(path.join(baseDir, "inbox"))).sort()).toEqual([
      "fremmed.json",
      "linsegryte.json",
    ]);
  });

  // Den andre kan være tatt ut av bruk. Da ville den nye blitt skjult med den (ADR 20270102-vftf).
  it.each([
    ["id", { id: VALID_RECIPE.id, slug: "en-annen-adresse" }],
    ["slug", { id: "recipe-en-annen", slug: VALID_RECIPE.slug }],
  ])("standardisering: stopper når en annen oppskrift har samme %s", async (_what, taken) => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    await saveImportedRecipe(baseDir, {
      recipe: Recipe.parse({ ...VALID_RECIPE, ...taken }),
      sourceIngredientLines: ["2 eggs"],
      candidateId: "en-annen-kandidat",
    });
    await putResponse(candidateId, "extract", VALID_EXTRACT);
    await handleSubmit(candidateId, "extract", baseDir, testIo);
    await putResponse(candidateId, "standardize", VALID_RECIPE);
    const result = await handleSubmit(candidateId, "standardize", baseDir, testIo);
    expect(result.message).toContain("er brukt av en annen oppskrift");
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("extracted");
  });

  it("standardisering: provenance settes deterministisk fra kandidat + register (ADR 0055)", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    await putResponse(candidateId, "extract", VALID_EXTRACT);
    await handleSubmit(candidateId, "extract", baseDir, testIo);

    // Svaret følger prompt v0.6.0: UTEN source/createdAt/updatedAt.
    const { source: _source, createdAt: _createdAt, updatedAt: _updatedAt, ...slim } = VALID_RECIPE;
    await putResponse(candidateId, "standardize", slim);
    const result = await handleSubmit(candidateId, "standardize", baseDir, testIo);
    expect(result.ok).toBe(true);

    const recipe = Recipe.parse(
      JSON.parse(await readFile(path.join(baseDir, "work", candidateId, "recipe.json"), "utf8")),
    );
    expect(recipe.source).toMatchObject({
      id: "srcmeta-linsegryte-med-gulrot",
      sourceRecordId: "src-godkjent-domene",
      sourceType: "manual_entry",
      title: "Red Lentil Stew", // kandidatens sourceTitle (fra ekstraksjonen)
      url: INBOX_ITEM.sourceUrl,
      retrievedAt: TS, // kandidatens discoveredAt
      retrievalMethod: "manual",
      reliabilityTier: "high",
      publisher: "Test-utgiver",
      license: "Test-lisens (fixture).",
    });
    expect(recipe.createdAt).toBe(TS);
    expect(recipe.updatedAt).toBe(TS);
  });

  it("Codex-P2-regresjon: feil provenance i svaret overstyres deterministisk", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    await putResponse(candidateId, "extract", VALID_EXTRACT);
    await handleSubmit(candidateId, "extract", baseDir, testIo);

    // Modellen «finner på» provenance som bryter kildepolicyen (file_import er ikke tillatt)
    // og egne tidsstempler – ingenting av det skal overleve.
    await putResponse(candidateId, "standardize", {
      ...VALID_RECIPE,
      source: {
        ...VALID_RECIPE.source,
        sourceRecordId: "src-en-helt-annen-kilde",
        sourceType: "other",
        retrievalMethod: "file_import",
        reliabilityTier: "low",
      },
      createdAt: "2020-01-01T00:00:00.000Z",
      updatedAt: "2020-01-01T00:00:00.000Z",
    });
    const result = await handleSubmit(candidateId, "standardize", baseDir, testIo);
    expect(result.ok).toBe(true);

    const recipe = Recipe.parse(
      JSON.parse(await readFile(path.join(baseDir, "work", candidateId, "recipe.json"), "utf8")),
    );
    expect(recipe.source.sourceRecordId).toBe("src-godkjent-domene");
    expect(recipe.source.sourceType).toBe("manual_entry");
    expect(recipe.source.retrievalMethod).toBe("manual");
    expect(recipe.source.reliabilityTier).toBe("high");
    // Modell-leverte tidsstempler overstyres alltid med pipelinens klokke.
    expect(recipe.createdAt).toBe(TS);
    expect(recipe.updatedAt).toBe(TS);
  });

  it("uthentingen kan rettes til standardiseringen er godkjent, og det gamle svaret gjelder ikke", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    const workFile = (name: string) => path.join(baseDir, "work", candidateId, name);
    await putResponse(candidateId, "extract", VALID_EXTRACT);
    await handleSubmit(candidateId, "extract", baseDir, testIo);
    await putResponse(candidateId, "standardize", VALID_RECIPE);

    // Samme uthenting på nytt endrer ingenting, så svaret beholdes.
    expect((await handleSubmit(candidateId, "extract", baseDir, testIo)).ok).toBe(true);
    expect(existsSync(workFile("standardize.response.json"))).toBe(true);

    const steps = [...VALID_EXTRACT.steps, "Server med brød."];
    await putResponse(candidateId, "extract", { ...VALID_EXTRACT, steps });
    expect((await handleSubmit(candidateId, "extract", baseDir, testIo)).ok).toBe(true);
    expect((await loadCandidate(baseDir, candidateId)).status).toBe("extracted");
    expect(existsSync(workFile("standardize.response.json"))).toBe(false);
    expect(await readFile(workFile("standardize.prompt.md"), "utf8")).toContain("Server med brød.");

    // Et ugyldig forsøk går ikke videre på den forrige uthentingen.
    await putResponse(candidateId, "extract", { ...VALID_EXTRACT, sourceUrl: "https://a.no/b" });
    expect((await handleSubmit(candidateId, "extract", baseDir, testIo)).ok).toBe(false);
    await putResponse(candidateId, "standardize", VALID_RECIPE);
    expect((await handleSubmit(candidateId, "standardize", baseDir, testIo)).ok).toBe(false);

    await putResponse(candidateId, "extract", VALID_EXTRACT);
    await handleSubmit(candidateId, "extract", baseDir, testIo);
    await putResponse(candidateId, "standardize", VALID_RECIPE);
    expect((await handleSubmit(candidateId, "standardize", baseDir, testIo)).ok).toBe(true);
    // Etter standardiseringen er det for sent.
    expect((await handleSubmit(candidateId, "extract", baseDir, testIo)).ok).toBe(false);
  });

  it("sammenligner med alle oppskriftene, også de siste i alfabetet", async () => {
    const { createFilePipelineStores } = await import("./fileStores");
    const names = Array.from(
      { length: 60 },
      (_, index) => `gryte-${String(index).padStart(2, "0")}`,
    );
    for (const name of names)
      await saveImportedRecipe(baseDir, {
        recipe: Recipe.parse({ ...VALID_RECIPE, id: `recipe-${name}`, slug: name, title: name }),
        sourceIngredientLines: ["1 cup red lentils"],
        candidateId: `kandidat-${name}`,
      });
    const { corpus } = createFilePipelineStores(baseDir, {
      excludeCandidateId: "kandidat-gryte-00",
    });
    const compared = await corpus.findComparableRecipes("gryte", []);
    expect(compared.map(({ title }) => title).sort()).toEqual(names.slice(1));
  });

  it("endret korpus etter dedup-prompten → regenerert prompt og nytt svar kreves (Codex P1)", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;
    await putResponse(candidateId, "extract", VALID_EXTRACT);
    await handleSubmit(candidateId, "extract", baseDir, testIo);
    await putResponse(candidateId, "standardize", VALID_RECIPE);
    await handleSubmit(candidateId, "standardize", baseDir, testIo);

    // En annen oppskrift importeres ETTER at dedup-prompten ble skrevet.
    const { saveImportedRecipe } = await import("./fileStores");
    await saveImportedRecipe(baseDir, {
      recipe: Recipe.parse({
        ...VALID_RECIPE,
        id: "recipe-annen-gryte",
        slug: "annen-gryte",
        title: "Annen gryte",
      }),
      sourceIngredientLines: ["1 cup green lentils"],
      candidateId: "annen-kandidat",
    });

    await putResponse(candidateId, "dedup", UNIQUE_DECISION);
    const stale = await handleSubmit(candidateId, "dedup", baseDir, testIo);
    expect(stale.ok).toBe(false);
    expect(stale.message).toContain("Korpuset har endret seg");
    // Det utdaterte svaret er slettet og prompten regenerert med den nye oppskriften.
    await expect(
      readFile(path.join(baseDir, "work", candidateId, "dedup.response.json"), "utf8"),
    ).rejects.toThrow();
    const regenerated = await readFile(
      path.join(baseDir, "work", candidateId, "dedup.prompt.md"),
      "utf8",
    );
    expect(regenerated).toContain("recipe-annen-gryte");

    // Ferskt svar mot regenerert prompt går gjennom.
    await putResponse(candidateId, "dedup", UNIQUE_DECISION);
    const fresh = await handleSubmit(candidateId, "dedup", baseDir, testIo);
    expect(fresh.ok).toBe(true);
    expect(fresh.message).toContain("IMPORTERT");
  });

  it("samme kildeside startes på nytt → forkastes i forfilteret", async () => {
    const testIo = io();
    await putInbox("a.json", INBOX_ITEM);
    await handleStart("a.json", baseDir, testIo);

    await putInbox("b.json", { ...INBOX_ITEM, sourceUrl: `${INBOX_ITEM.sourceUrl}?utm_source=x` });
    const second = await handleStart("b.json", baseDir, testIo);
    expect(second.message).toContain("FORKASTET i forfilteret");

    const statuses = (await listCandidates(baseDir)).map((candidate) => candidate.status).sort();
    expect(statuses).toEqual(["prefiltered", "rejected"]);
  });

  it("submit i feil rekkefølge avvises med veiledning", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);
    const candidateId = (await listCandidates(baseDir))[0]!.id;

    const wrong = await handleSubmit(candidateId, "dedup", baseDir, testIo);
    expect(wrong.ok).toBe(false);
    expect(wrong.message).toContain("krever «parsed»");
  });

  it("status viser kandidater med neste handling", async () => {
    const testIo = io();
    await putInbox("linsegryte.json", INBOX_ITEM);
    await handleStart("linsegryte.json", baseDir, testIo);

    const status = await handleStatus(baseDir);
    expect(status.message).toContain("prefiltered");
    expect(status.message).toContain("submit --step extract");
  });
});
