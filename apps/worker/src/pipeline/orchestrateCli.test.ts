import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { SourceRecord } from "@etisk-mat/domain";
import { handleOrchestrate, type ModelResponder } from "./orchestrateCli";
import { listCandidates, loadCandidate, loadReviewIssues } from "./fileStores";

const TS = "2026-06-12T12:00:00.000Z";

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

const io = () => {
  let counter = 0;
  return {
    now: () => new Date(TS),
    createId: () => `id-${(counter += 1)}`,
    modelName: "claude-code-test",
    sourceRecords: [TEST_SOURCE_RECORD],
    canonicalIngredients: [{ id: "ing-mvt-rode-linser", canonicalName: "Røde linser" }],
    // nutritionEvidence utelatt ⇒ ekte Matvaretabellen-bevis (gir helse- + miljøskår over terskel).
  };
};

const INBOX_ITEM = {
  sourceRecordId: "src-godkjent-domene",
  sourceUrl: "https://www.example.com/oppskrift/red-lentil-stew/",
  rawSourceContent:
    "<html><h1>Red Lentil Stew</h1><p>Serves <b>4</b></p>1 cup (200 g) red lentils. Simmer for 20 minutes.</html>",
};

const RESPONSES: Partial<Record<string, unknown>> = {
  extract: {
    title: "Red Lentil Stew",
    language: "en",
    ingredientLines: ["1 cup (200 g) red lentils"],
    steps: ["Rinse the lentils.", "Simmer for 20 minutes."],
    servings: 4,
    servingsText: "Serves 4",
    sourceUrl: INBOX_ITEM.sourceUrl,
  },
  standardize: {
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
  },
  dedup: { decision: "unique", reasoning: "Ingen eksisterende rett.", confidence: 0.9 },
  canonicalize: {
    decisions: [
      {
        recipeIngredientId: "ing-rode-linser",
        decision: "match_existing",
        canonicalIngredientId: "ing-mvt-rode-linser",
        mergeConfidence: 0.95,
        mergeReason: "Samme råvare (røde linser).",
      },
    ],
  },
  explain: {
    subjectType: "recipe",
    shortText: "Grovt anslag for helse og miljø; lav sikkerhet.",
    technicalText: "recipe@1.0.0 med lav confidence; flere delskårer mangler bevis.",
  },
  equip: {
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
        text: "Finn frem utstyr: kjele.",
        equipment: ["Kjele"],
      },
      {
        id: "g-2",
        order: 2,
        kind: "cook",
        text: "La linsene småkoke i kjelen i 20 minutter.",
        equipment: ["Kjele"],
        ingredientRefs: [{ recipeIngredientPosition: 0 }],
        timer: { durationSeconds: 1200, label: "Småkok" },
      },
    ],
    confidence: 0.5,
    status: "needs_review",
  },
  review: {
    status: "pass_with_warnings",
    noncriticalFindings: [
      { category: "skjult_usikkerhet", detail: "Helse dekker 2 av 5 delskårer; ærlig oppgitt." },
    ],
  },
};

const respond: ModelResponder = (step) => JSON.stringify(RESPONSES[step] ?? {});

let baseDir: string;

async function putInbox(name: string, item: unknown): Promise<void> {
  await mkdir(path.join(baseDir, "inbox"), { recursive: true });
  await writeFile(path.join(baseDir, "inbox", name), JSON.stringify(item, null, 2), "utf8");
}

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "orchestrate-cli-"));
});

describe("pipeline run (orkestrator, ADR 0086)", () => {
  it("driver et innboks-element hele veien til porsjonen skal vurderes med en KI-svargiver", async () => {
    await putInbox("linsegryte.json", INBOX_ITEM);
    const result = await handleOrchestrate(baseDir, { io: io(), respond, acquireGaps: false });
    expect(result.ok).toBe(true);

    const candidates = await listCandidates(baseDir);
    expect(candidates).toHaveLength(1);
    const { id } = candidates[0]!;
    expect((await loadCandidate(baseDir, id)).status).toBe("needs_review");
    expect((await loadReviewIssues(baseDir, id)).map(({ kind }) => kind)).toEqual([
      "unreviewed_portions",
    ]);
  });

  it("uten svargiver: kjører til første KI-steg og rapporterer handoff", async () => {
    await putInbox("linsegryte.json", INBOX_ITEM);
    const result = await handleOrchestrate(baseDir, { io: io(), acquireGaps: false });
    expect(result.ok).toBe(true);

    const candidates = await listCandidates(baseDir);
    // start kjørte (forfilter) men extract er et KI-steg uten svargiver ⇒ stopp på prefiltered.
    expect((await loadCandidate(baseDir, candidates[0]!.id)).status).toBe("prefiltered");
    expect(result.message).toContain("venter på KI-svar");
    expect(result.message).toContain("--step extract");
  });

  it("dry-run uten crawl forhåndsviser uten å mutere innboksen (Codex P2)", async () => {
    await putInbox("linsegryte.json", INBOX_ITEM);
    const result = await handleOrchestrate(baseDir, { io: io(), dryRun: true, acquireGaps: false });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("DRY-RUN");
    expect(result.message).toContain("linsegryte.json");
    // Ingen kandidat startet, innboks-fila ligger urørt.
    expect(await listCandidates(baseDir)).toHaveLength(0);
    const { readdir } = await import("node:fs/promises");
    expect(await readdir(path.join(baseDir, "inbox"))).toEqual(["linsegryte.json"]);
  });

  it("crawl + dry-run rapporterer plan uten å starte noe", async () => {
    const fakeFetch = (async (input: string | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/robots.txt"))
        return new Response("User-agent: *\nAllow: /", { status: 200 });
      // Leser-stien /wiki/<tittel>?action=raw gir rå wikitekst (ADR 0087), ikke JSON.
      return new Response("* x", { status: 200 });
    }) as unknown as typeof fetch;

    const result = await handleOrchestrate(baseDir, {
      crawl: true,
      dryRun: true,
      crawlOptions: {
        fetchImpl: fakeFetch,
        sleepImpl: async () => {},
        seeds: [{ title: "Cookbook:Guacamole", note: "a" }],
      },
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("DRY-RUN");
    expect(await listCandidates(baseDir)).toHaveLength(0);
  });
});
