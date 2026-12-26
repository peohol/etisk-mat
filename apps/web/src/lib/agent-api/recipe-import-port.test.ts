import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RecipeSubmission } from "@etisk-mat/domain";

vi.mock("server-only", () => ({}));

const submissions: RecipeSubmission[] = [];
vi.mock("@/lib/supabase/recipe-submission", () => ({
  getRecipeSubmissionRepository: () => ({ list: async () => submissions }),
}));
const locks: Array<{ id: string; candidateId: string; baseline: string; requestedAt: string }> = [];
vi.mock("@/lib/supabase/recipe-rerun-requests", () => ({
  getRecipeRerunRequestStore: () => ({
    listSince: async () => [...locks].reverse(),
    claim: async (rows: Array<{ candidateId: string; baseline: string }>) => {
      const claimed: Array<{ id: string; candidateId: string }> = [];
      for (const row of rows) {
        if (locks.some((item) => item.candidateId === row.candidateId)) continue;
        const id = `lock-${locks.length + 1}`;
        locks.push({ id, ...row, requestedAt: "2026-12-10T11:00:00Z" });
        claimed.push({ id, candidateId: row.candidateId });
      }
      return claimed;
    },
    release: async (ids: string[]) => {
      for (const id of ids)
        locks.splice(
          locks.findIndex((item) => item.id === id),
          1,
        );
    },
  }),
}));
const triggers: string[] = [];
let triggerOutcome: "sent" | "failed" = "sent";
vi.mock("@/lib/pipeline-trigger", () => ({
  triggerPipelineRun: async (reason: string) => {
    triggers.push(reason);
    return { outcome: triggerOutcome };
  },
}));

const FIXTURE_ROOT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "__fixtures__",
  "trinn-e",
);
vi.spyOn(process, "cwd").mockReturnValue(FIXTURE_ROOT);

const { createWebRecipeImportPort } = await import("./recipe-import-port");

function submission(id: string, overrides: Partial<RecipeSubmission> = {}): RecipeSubmission {
  return {
    id,
    rawText: "Suppe: 1 l vann, 2 gulrøtter.",
    status: "inbox",
    createdAt: "2026-12-10T10:00:00.000Z",
    updatedAt: "2026-12-10T10:00:00.000Z",
    ...overrides,
  } as RecipeSubmission;
}

beforeEach(() => {
  submissions.length = 0;
  locks.length = 0;
  triggers.length = 0;
  triggerOutcome = "sent";
});

describe("nye oppskrifter fra admin (ADR 0188)", () => {
  it("avleder hvor innsendingen er fra innsendingen og fil-køen", async () => {
    submissions.push(
      submission("sub-inn", { status: "queued" }),
      submission("sub-venter"),
      submission("sub-ekstern", { sourceUrl: "https://example.com/oppskrift" }),
      submission("sub-tatt", { status: "queued" }),
      submission("sub-borte", { status: "discarded" }),
    );
    const views = await createWebRecipeImportPort().list();
    expect(Object.fromEntries(views.map((view) => [view.submissionId, view.state]))).toEqual({
      "sub-inn": "in_pipeline",
      "sub-venter": "waiting_for_intake",
      "sub-ekstern": "external_source",
      "sub-tatt": "taken_in",
      "sub-borte": "discarded",
    });
    expect(views[0]!.candidate).toMatchObject({
      candidateId: "7a1c2e3f-4b5d-4e6f-8a9b-0c1d2e3f4a5b",
      status: "needs_review",
    });
  });

  it("følger en lenke til en godkjent kilde, og kandidaten når siden alt er hentet", async () => {
    submissions.push(
      submission("sub-ny-lenke", {
        sourceUrl: "https://en.wikibooks.org/wiki/Cookbook:Finnes_Ikke",
      }),
      submission("sub-kjent-lenke", {
        sourceUrl: "https://en.wikibooks.org/wiki/Cookbook:Lenket_Suppe",
      }),
      submission("sub-lenket", {
        sourceUrl: "https://en.wikibooks.org/wiki/Cookbook:Omdirigert",
        status: "queued",
      }),
    );
    const views = await createWebRecipeImportPort().list();
    expect(views.map((view) => [view.state, view.candidate?.candidateId])).toEqual([
      ["waiting_for_intake", undefined],
      ["in_pipeline", "8b2d3f40-5c6e-4f70-9bac-1d2e3f4a5b6c"],
      ["in_pipeline", "8b2d3f40-5c6e-4f70-9bac-1d2e3f4a5b6c"],
    ]);
  });

  it("ber om én kjøring per innsending i låsevinduet, og slipper låsen når varselet feiler", async () => {
    submissions.push(submission("sub-venter"));
    const port = createWebRecipeImportPort();
    triggerOutcome = "failed";
    expect(await port.requestRun(["sub-venter"], "Test.")).toEqual({ outcome: "failed" });
    expect(locks).toEqual([]);
    triggerOutcome = "sent";
    expect(await port.requestRun(["sub-venter"], "Test.")).toEqual({ outcome: "sent" });
    expect(triggers.at(-1)).toContain("intake-submissions");
    expect(await port.requestRun(["sub-venter"], "Test.")).toMatchObject({
      outcome: "already_running",
    });
    expect((await port.get("sub-venter"))?.runRequestedAt).toBe("2026-12-10T11:00:00Z");
  });
});
