import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  buildRecipeSubmission,
  type RecipeSubmission,
  type RecipeSubmissionStatus,
} from "@etisk-mat/domain";
import {
  buildInboxItemFromSubmission,
  handleIntakeSubmissions,
  staticSubmissionsIntakePort,
  submissionSourceUrl,
  type RecipeSubmissionsIntakePort,
} from "./intakeSubmissionsCli";
import { INBOX_ITEM_SCHEMA } from "./pipelineCli";
import { handleStart } from "./pipelineCli";
import { listCandidates } from "./fileStores";

const TS = "2026-06-27T10:00:00.000Z";
const NOW = "2026-06-27T12:00:00.000Z";

function submission(id: string, overrides: Partial<RecipeSubmission> = {}): RecipeSubmission {
  const built = buildRecipeSubmission(
    {
      rawText: "Tomatsuppe\n\n2 bokser hakkede tomater\n1 løk\n\nKok alt i 20 minutter.",
      sourceTitle: "Tomatsuppe",
    },
    { id, now: TS },
  );
  return { ...built, ...overrides };
}

let baseDir: string;
beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "intake-submissions-"));
});

async function inboxFiles(): Promise<string[]> {
  return (await readdir(path.join(baseDir, "inbox"))).sort();
}

describe("handleIntakeSubmissions", () => {
  it("skriver et fil-innboks-element og flytter status til queued for hver inbox-innsending", async () => {
    const statusChanges: { id: string; status: RecipeSubmissionStatus; now: string }[] = [];
    const port = staticSubmissionsIntakePort(
      [submission("sub-1"), submission("sub-2")],
      statusChanges,
    );

    const result = await handleIntakeSubmissions(baseDir, {
      submissions: port,
      now: () => new Date(NOW),
    });

    expect(result.ok).toBe(true);
    expect(await inboxFiles()).toEqual(["submission-sub-1.json", "submission-sub-2.json"]);
    expect(statusChanges).toEqual([
      { id: "sub-1", status: "queued", now: NOW },
      { id: "sub-2", status: "queued", now: NOW },
    ]);

    // Det skrevne elementet er et gyldig INBOX_ITEM med synket, on-domain kilde-URL.
    const raw = JSON.parse(
      await readFile(path.join(baseDir, "inbox", "submission-sub-1.json"), "utf8"),
    );
    const item = INBOX_ITEM_SCHEMA.parse(raw);
    expect(item.sourceRecordId).toBe("src-admin-manual-entry");
    expect(item.sourceUrl).toBe(submissionSourceUrl("sub-1"));
    expect(item.sourceTitle).toBe("Tomatsuppe");
    expect(item.rawSourceContent).toContain("Tomatsuppe");
  });

  it("hopper over innsendinger som ikke har status inbox", async () => {
    const port = staticSubmissionsIntakePort([
      submission("sub-queued", { status: "queued" }),
      submission("sub-discarded", { status: "discarded" }),
    ]);

    const result = await handleIntakeSubmissions(baseDir, { submissions: port });

    expect(result.ok).toBe(true);
    expect(result.message).toContain("Ingen admin-innsendinger");
    expect(existsSync(path.join(baseDir, "inbox"))).toBe(true);
    expect(await inboxFiles()).toEqual([]);
  });

  it("tørrkjøring skriver ingen filer og flytter ingen status", async () => {
    const statusChanges: { id: string; status: RecipeSubmissionStatus; now: string }[] = [];
    const port = staticSubmissionsIntakePort([submission("sub-1")], statusChanges);

    const result = await handleIntakeSubmissions(baseDir, { submissions: port, dryRun: true });

    expect(result.ok).toBe(true);
    expect(result.message).toContain("TØRRKJØRING");
    expect(await inboxFiles()).toEqual([]);
    expect(statusChanges).toEqual([]);
  });

  it("det skrevne fil-elementet passerer den uendrede kildepolicy-gaten i pipeline start", async () => {
    // End-to-end: src-admin-manual-entry + synket URL skal slippe gjennom ADR 0051-gaten (det
    // reelle registeret), uten policy-unntak. Bekrefter at en kandidat faktisk opprettes.
    const port = staticSubmissionsIntakePort([submission("sub-e2e")]);
    await handleIntakeSubmissions(baseDir, { submissions: port });

    const start = await handleStart("submission-sub-e2e.json", baseDir, {
      now: () => new Date(NOW),
    });

    expect(start.ok).toBe(true);
    const candidates = await listCandidates(baseDir);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.sourceRecordId).toBe("src-admin-manual-entry");
    expect(candidates[0]?.sourceUrl).toBe(submissionSourceUrl("sub-e2e"));
  });

  it("hopper over en innsending med usikker id (sti-traversering) uten å skrive utenfor inbox/", async () => {
    const statusChanges: { id: string; status: RecipeSubmissionStatus; now: string }[] = [];
    const port = staticSubmissionsIntakePort(
      [submission("../escape", { status: "inbox" })],
      statusChanges,
    );

    const result = await handleIntakeSubmissions(baseDir, { submissions: port });

    expect(result.ok).toBe(true);
    expect(result.message).toContain("usikker id");
    expect(await inboxFiles()).toEqual([]);
    expect(statusChanges).toEqual([]);
  });

  it("hopper over en innsending med EKSTERN kilde-URL (ingen hvitvasking forbi crawle-policyen)", async () => {
    const statusChanges: { id: string; status: RecipeSubmissionStatus; now: string }[] = [];
    const port = staticSubmissionsIntakePort(
      [submission("sub-ext", { sourceUrl: "https://www.allrecipes.com/recipe/123" })],
      statusChanges,
    );

    const result = await handleIntakeSubmissions(baseDir, { submissions: port });

    expect(result.ok).toBe(true);
    expect(result.message).toContain("ekstern kilde-URL");
    expect(await inboxFiles()).toEqual([]);
    expect(statusChanges).toEqual([]);
  });

  it("tar inn en innsending med en kilde-URL PÅ etiskmat.no (regnes som eget/manuelt bidrag)", async () => {
    const port = staticSubmissionsIntakePort([
      submission("sub-house", { sourceUrl: "https://etiskmat.no/blogg/min-oppskrift" }),
    ]);

    const result = await handleIntakeSubmissions(baseDir, { submissions: port });

    expect(result.ok).toBe(true);
    expect(await inboxFiles()).toEqual(["submission-sub-house.json"]);
  });

  it("svelger en kastet feil fra setStatus: fila er skrevet, telles som uflyttet, og resten behandles", async () => {
    // Port der setStatus KASTER for den første innsendingen (Supabase-feil), men virker for den andre.
    let calls = 0;
    const port: RecipeSubmissionsIntakePort = {
      list: async () => [submission("sub-a"), submission("sub-b")],
      setStatus: async (id) => {
        calls += 1;
        if (id === "sub-a") throw new Error("Supabase nede");
        return true;
      },
    };

    const result = await handleIntakeSubmissions(baseDir, {
      submissions: port,
      now: () => new Date(NOW),
    });

    expect(result.ok).toBe(true);
    // Begge fil-elementene ble skrevet (intaket aborterte ikke på den kastede feilen).
    expect(await inboxFiles()).toEqual(["submission-sub-a.json", "submission-sub-b.json"]);
    expect(result.message).toContain("Supabase nede");
    expect(result.message).toContain("1 tatt inn");
    expect(result.message).toContain("1 med uflyttet status");
    expect(calls).toBe(2);
  });

  it("buildInboxItemFromSubmission utelater sourceTitle når innsendingen mangler den", () => {
    const item = buildInboxItemFromSubmission(submission("sub-1", { sourceTitle: undefined }));
    expect(item.sourceTitle).toBeUndefined();
    expect(item.sourceRecordId).toBe("src-admin-manual-entry");
  });
});
