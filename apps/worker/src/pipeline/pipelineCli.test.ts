import { mkdtemp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { Recipe } from "@etisk-mat/domain";
import { handleStart, handleStatus, handleSubmit } from "./pipelineCli";
import { listCandidates, loadCandidate } from "./fileStores";

const TS = "2026-06-12T12:00:00.000Z";
const io = () => {
  let counter = 0;
  return {
    now: () => new Date(TS),
    createId: () => `id-${(counter += 1)}`,
    modelName: "claude-code-test",
  };
};

const INBOX_ITEM = {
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
  sourceUrl: INBOX_ITEM.sourceUrl,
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
    url: INBOX_ITEM.sourceUrl,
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

    const final = await loadCandidate(baseDir, candidateId);
    expect(final.status).toBe("deduped");
    expect(final.provenanceRunIds).toHaveLength(3);
    // Importert utkast + tre ProvenanceRun-filer er skrevet.
    expect(await readdir(path.join(baseDir, "recipes"))).toEqual([
      "recipe-linsegryte-med-gulrot.json",
    ]);
    expect((await readdir(path.join(baseDir, "runs"))).length).toBe(3);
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
