import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RecipeSubmission } from "@etisk-mat/domain";

vi.mock("server-only", () => ({}));

const submissions: RecipeSubmission[] = [];
vi.mock("@/lib/supabase/recipe-submission", () => ({
  getRecipeSubmissionRepository: () => ({ list: async () => submissions }),
}));
interface Lock {
  id: string;
  candidateId: string;
  baseline: string;
  requestedAt: string;
}
const locks: Lock[] = [];
vi.mock("@/lib/supabase/recipe-rerun-requests", () => ({
  getRecipeRerunRequestStore: () => ({
    listSince: async (since: string) => locks.filter((lock) => lock.requestedAt >= since).reverse(),
    claim: async (rows: Array<{ candidateId: string; baseline: string }>) =>
      rows.map((row) => {
        const lock = { id: `lock-${locks.length}`, ...row, requestedAt: new Date().toISOString() };
        locks.push(lock);
        return { id: lock.id, candidateId: lock.candidateId };
      }),
    release: async (ids: string[]) => {
      for (const id of ids)
        locks.splice(
          locks.findIndex((lock) => lock.id === id),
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

vi.spyOn(process, "cwd").mockReturnValue(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "__fixtures__", "trinn-c"),
);

const { createWebPipelineRunPort, requestPipelineRun } = await import("./pipeline-run");

const CANDIDATE = "6f6b30f7-202c-4d3c-9cb0-4ed4840cafd3";
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const submission = (id: string, status: RecipeSubmission["status"] = "inbox") =>
  ({
    id,
    rawText: "Suppe: 1 l vann, 2 gulrøtter.",
    status,
    createdAt: hoursAgo(1),
    updatedAt: hoursAgo(1),
  }) as RecipeSubmission;

beforeEach(() => {
  submissions.length = 0;
  locks.length = 0;
  triggers.length = 0;
  triggerOutcome = "sent";
});

describe("én vei til en ny pipelinekjøring", () => {
  it("samler oppskrifter og innsendinger i én kjøring, og bestiller ingen ny før den er tatt i bruk", async () => {
    submissions.push(submission("s1"), submission("s2"));
    expect(
      await requestPipelineRun({ candidateIds: [CANDIDATE], submissionIds: ["s1"] }, "Test.", "t"),
    ).toEqual({ outcome: "sent" });
    expect(triggers).toHaveLength(1);
    expect(triggers[0]).toContain("intake-submissions");
    expect(triggers[0]).toContain("resume-held-back");

    expect(await requestPipelineRun({ submissionIds: ["s2"] }, "Test.", "t")).toEqual({
      outcome: "already_running",
      alreadyRunning: ["s2"],
    });
    expect(triggers).toHaveLength(1);
    expect(
      (await createWebPipelineRunPort().listInProgress()).map((run) => [run.type, run.id]),
    ).toEqual([
      ["recipe", CANDIDATE],
      ["submission", "s1"],
    ]);
  });

  it("regner en innsending som er tatt inn, men ikke merget, som en pågående kjøring", async () => {
    submissions.push(submission("s1", "queued"), submission("s2"));
    expect(await requestPipelineRun({ submissionIds: ["s2"] }, "Test.", "t")).toMatchObject({
      outcome: "already_running",
    });
  });

  it("slipper låsene når bestillingen ikke kom fram, så neste forsøk går gjennom", async () => {
    submissions.push(submission("s1"));
    triggerOutcome = "failed";
    const targets = { candidateIds: [CANDIDATE], submissionIds: ["s1"] };
    expect(await requestPipelineRun(targets, "Test.", "t")).toEqual({ outcome: "failed" });
    expect(locks).toEqual([]);
    triggerOutcome = "sent";
    expect(await requestPipelineRun(targets, "Test.", "t")).toEqual({ outcome: "sent" });
  });

  it("viser kjøringer som ikke ga resultat da låsen løp ut", async () => {
    submissions.push(submission("s1"));
    await requestPipelineRun({ candidateIds: [CANDIDATE], submissionIds: ["s1"] }, "Test.", "t");
    const port = createWebPipelineRunPort();
    expect(await port.listWithoutEffect()).toEqual([]);
    for (const lock of locks) lock.requestedAt = hoursAgo(13);
    expect(await port.listInProgress()).toEqual([]);
    expect((await port.listWithoutEffect()).map((run) => run.id)).toEqual([CANDIDATE, "s1"]);
    // Er filene endret siden, ga kjøringen resultat.
    locks[0]!.baseline = "en-annen-versjon";
    expect((await port.listWithoutEffect()).map((run) => run.id)).toEqual(["s1"]);
  });
});
