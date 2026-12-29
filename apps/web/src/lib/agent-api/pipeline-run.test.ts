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
let nextLock = 0;
vi.mock("@/lib/supabase/recipe-rerun-requests", () => ({
  getRecipeRerunRequestStore: () => ({
    listSince: async (since: string) => locks.filter((lock) => lock.requestedAt >= since).reverse(),
    // Som databasen: rydder ferdige rader for de samme filene, og alle nye rader får samme tidspunkt.
    claim: async (
      rows: Array<{ candidateId: string; baseline: string }>,
      _by: string,
      finishedUntil: string,
    ) => {
      const same = (lock: Lock) =>
        rows.some((row) => row.candidateId === lock.candidateId && row.baseline === lock.baseline);
      const kept = locks.filter((lock) => !(same(lock) && lock.requestedAt <= finishedUntil));
      locks.splice(0, locks.length, ...kept);
      const requestedAt = new Date().toISOString();
      const added = rows
        .filter((row) => !locks.some((lock) => lock.candidateId === row.candidateId && same(lock)))
        .map((row) => ({ id: `lock-${(nextLock += 1)}`, ...row, requestedAt }));
      locks.push(...added);
      return added.map(({ id, candidateId }) => ({ id, candidateId }));
    },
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

const { createWebPipelineRunPort, recipeRunHistory, requestPipelineRun, rerunsInProgress } =
  await import("./pipeline-run");

const OTHER = "1246b270-9425-49e4-b7eb-ae94642bb1bb";
const CANDIDATE = "6f6b30f7-202c-4d3c-9cb0-4ed4840cafd3";
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const submission = (id: string, status: RecipeSubmission["status"] = "inbox", age = 1) =>
  ({
    id,
    rawText: "Suppe: 1 l vann, 2 gulrøtter.",
    status,
    createdAt: hoursAgo(age),
    updatedAt: hoursAgo(age),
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
      (await createWebPipelineRunPort().listInProgress()).map((run) => [run.type, run.id]).sort(),
    ).toEqual([
      ["recipe", CANDIDATE],
      ["submission", "s1"],
    ]);
  });

  it("bestiller ny henting av kilden på samme måte, med ett mål per oppskrift (#786)", async () => {
    const targets = { candidateIds: [CANDIDATE], refetchIds: [CANDIDATE] };
    expect(await requestPipelineRun(targets, "Test.", "t")).toEqual({ outcome: "sent" });
    expect(locks.map((lock) => lock.candidateId)).toEqual([CANDIDATE, `refetch:${CANDIDATE}`]);
    // Hentingen må komme før løsningene, som gjelder den gamle teksten.
    expect(triggers[0]).toMatch(/refetch-ordered.*apply-review-issues/s);
    expect([...(await rerunsInProgress()).keys()]).toEqual([CANDIDATE]);
    expect((await recipeRunHistory()).get(CANDIDATE)).toMatchObject({ count: 1, unchanged: true });
    expect(await requestPipelineRun({ candidateIds: [OTHER] }, "Test.", "t")).toMatchObject({
      outcome: "already_running",
    });
  });

  it("bestiller bare nye steg med ett mål per oppskrift, uten å hente kilden (ADR 20261229-st09)", async () => {
    expect(await requestPipelineRun({ stepsOnlyIds: [CANDIDATE] }, "Test.", "t")).toEqual({
      outcome: "sent",
    });
    expect(locks.map((lock) => lock.candidateId)).toEqual([CANDIDATE, `steps:${CANDIDATE}`]);
    expect(triggers[0]).toContain("rerun-ordered");
    expect(triggers[0]).not.toContain("refetch-ordered");
    expect([...(await rerunsInProgress()).keys()]).toEqual([CANDIDATE]);
    expect((await createWebPipelineRunPort().listInProgress()).map(({ id }) => id)).toEqual([
      CANDIDATE,
    ]);
  });

  it("slipper bare én av en vanlig kjøring og en ny henting som bestilles samtidig (#786)", async () => {
    for (const [refetchFirst, rereadUnchanged] of [
      [true, false],
      [false, false],
      [true, true],
      [false, true],
    ] as const) {
      locks.length = 0;
      triggers.length = 0;
      const orders = [{ refetchIds: [CANDIDATE], rereadUnchanged }, { candidateIds: [CANDIDATE] }];
      const outcomes = await Promise.all(
        (refetchFirst ? orders : orders.reverse()).map((targets) =>
          requestPipelineRun(targets, "Test.", "t"),
        ),
      );
      expect(outcomes.map((item) => item.outcome)).toEqual(["sent", "already_running"]);
      expect(triggers).toHaveLength(1);
      // Taperen legger ikke igjen en bestilling av ny henting i den andre kjøringen.
      expect(locks.map((lock) => lock.candidateId)).toEqual(
        refetchFirst
          ? [CANDIDATE, `refetch:${rereadUnchanged ? "reread:" : ""}${CANDIDATE}`]
          : [CANDIDATE],
      );
    }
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

  it("regner kjøringen som ferdig når ett av målene er tatt i bruk, og slipper de andre til", async () => {
    submissions.push(submission("s1"));
    await requestPipelineRun({ candidateIds: [CANDIDATE, OTHER] }, "Test.", "t");
    expect(await requestPipelineRun({ submissionIds: ["s1"] }, "Test.", "t")).toMatchObject({
      outcome: "already_running",
    });
    // PR-en er merget: den ene er endret, den andre ble stående uendret.
    locks[0]!.baseline = "en-annen-versjon";
    expect(await rerunsInProgress()).toEqual(new Map());
    expect((await recipeRunHistory()).get(OTHER)).toMatchObject({ unchanged: true, count: 1 });
    expect(await requestPipelineRun({ submissionIds: ["s1"] }, "Test.", "t")).toEqual({
      outcome: "sent",
    });
  });

  it("kan bestille en uendret oppskrift på nytt når den forrige kjøringen er ferdig", async () => {
    await requestPipelineRun({ candidateIds: [CANDIDATE, OTHER] }, "Test.", "t");
    // Ett tidspunkt for hele kjøringen: to kall til klokka kan gi ulike millisekunder og dermed to kjøringer.
    const requestedAt = hoursAgo(1);
    for (const lock of locks) lock.requestedAt = requestedAt;
    locks[0]!.baseline = "en-annen-versjon";
    expect(await requestPipelineRun({ candidateIds: [OTHER] }, "Test.", "t")).toEqual({
      outcome: "sent",
    });
    // Historikken for den andre er beholdt.
    expect(locks.map((lock) => lock.candidateId)).toEqual([CANDIDATE, OTHER]);
  });

  it("holder igjen for en eldre innsending så lenge kjøringen den er med i, pågår", async () => {
    submissions.push(submission("s-gammel", "inbox", 20), submission("s2"));
    await requestPipelineRun({ submissionIds: ["s-gammel"] }, "Test.", "t");
    submissions[0] = submission("s-gammel", "queued", 20);
    locks[0]!.requestedAt = hoursAgo(5);
    expect(await requestPipelineRun({ submissionIds: ["s2"] }, "Test.", "t")).toMatchObject({
      outcome: "already_running",
    });
  });

  it("viser en innsending som ikke ble tatt inn, og slipper andre til", async () => {
    submissions.push(submission("s1"), submission("s2"));
    await requestPipelineRun({ submissionIds: ["s1"] }, "Test.", "t");
    const port = createWebPipelineRunPort();
    expect(await port.listSubmissionsLeftBehind()).toEqual([]);
    locks[0]!.requestedAt = hoursAgo(3);
    expect(await port.listInProgress()).toEqual([]);
    expect((await port.listSubmissionsLeftBehind()).map((run) => run.id)).toEqual(["s1"]);
    expect(await requestPipelineRun({ submissionIds: ["s2"] }, "Test.", "t")).toEqual({
      outcome: "sent",
    });
  });
});
