import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as AgentApi from "@etisk-mat/agent-api";
import type { RecipeSubmission } from "@etisk-mat/domain";

vi.mock("server-only", () => ({}));

const submissions: RecipeSubmission[] = [];
vi.mock("@/lib/supabase/recipe-submission", () => ({
  getRecipeSubmissionRepository: () => ({
    list: async () => [...submissions],
    findById: async (id: string) => submissions.find((item) => item.id === id) ?? null,
    create: async (submission: RecipeSubmission) => {
      if (submission.sourceUrl === failingUrl) throw new Error("databasen svarte ikke");
      if (submissions.some((item) => item.id === submission.id)) throw new Error("duplicate key");
      submissions.push(submission);
      return submission;
    },
  }),
}));
let failingUrl: string | undefined;
const queued: Array<{ kind: string; subjectId: string }> = [];
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({}) }));
vi.mock("@etisk-mat/agent-api", async (importOriginal) => ({
  ...(await importOriginal<typeof AgentApi>()),
  createSupabaseAgentApiPorts: () => ({
    queue: { enqueue: async (task: (typeof queued)[number]) => void queued.push(task) },
  }),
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
  queued.length = 0;
  failingUrl = undefined;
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

describe("bestilte oppskriftslenker (ADR 20261228-mpzw)", () => {
  const page = (title: string) => `https://en.wikibooks.org/wiki/Cookbook:${title}`;
  const order = "cmsg_012YDkr8PxKh53tRsbUd";
  const submit = (...urls: string[]) =>
    createWebRecipeImportPort().submitLinks({ urls, orderMessageId: order, submittedBy: "Dev" });

  it("lagrer hver side én gang, sporbart til bestillingen, og ber om én kjøring for alle", async () => {
    const result = await submit(page("Ny_Rett"), page("Ny%20Rett"), page("Annen_Rett"));
    expect(result).toMatchObject({
      ok: true,
      submitted: [{ url: page("Ny_Rett") }, { url: page("Annen_Rett") }],
      alreadyKnown: [],
      failed: [],
      run: "sent",
    });
    expect(submissions).toHaveLength(2);
    expect(submissions[0]).toMatchObject({
      rawText: page("Ny_Rett"),
      sourceUrl: page("Ny_Rett"),
      submittedBy: "Dev",
      note: expect.stringContaining(order),
      status: "inbox",
    });
    expect(triggers).toHaveLength(1);
    for (const { id } of submissions) expect(triggers[0]).toContain(id);
    expect(queued.map(({ kind, subjectId }) => [kind, subjectId])).toEqual(
      submissions.map(({ id }) => ["import_recipe", id]),
    );
  });

  it("sender ingen inn når én lenke er til noe annet enn en godkjent oppskriftskilde", async () => {
    const others = [
      "https://www.allrecipes.com/recipe/1",
      "https://www.etiskmat.no/oppskrifter/x",
      "https://en.wikibooks.org/wiki/Chess",
      "https://en.wikibooks.org.example.com/wiki/Cookbook:Falafel",
    ];
    expect(await submit(page("Ny_Rett"), ...others)).toEqual({
      ok: false,
      code: "source_not_approved",
      notApproved: others,
    });
    expect(submissions).toEqual([]);
    expect(triggers).toEqual([]);
  });

  it("kan gjentas: kjente sider sendes ikke inn igjen, men en forkastet kan", async () => {
    submissions.push(
      submission("sub-venter", { sourceUrl: page("Venter") }),
      submission("sub-forkastet", { sourceUrl: page("Forkastet"), status: "discarded" }),
    );
    expect(await submit(page("Venter"), page("Lenket_Suppe"))).toMatchObject({
      ok: true,
      submitted: [],
      alreadyKnown: [
        { url: page("Venter"), submissionId: "sub-venter", state: "waiting_for_intake" },
        { url: page("Lenket_Suppe"), submissionId: null, state: "in_pipeline" },
      ],
      run: null,
    });
    expect(submissions).toHaveLength(2);
    expect(triggers).toEqual([]);
    expect(await submit(page("Forkastet"))).toMatchObject({ submitted: [{}], run: "sent" });
  });

  it("lagrer siden én gang når to kall går samtidig", async () => {
    const results = await Promise.all([submit(page("Ny_Rett")), submit(page("Ny_Rett"))]);
    expect(submissions).toHaveLength(1);
    const id = submissions[0]!.id;
    expect(results).toMatchObject([
      { submitted: [{ submissionId: id }], alreadyKnown: [], failed: [] },
      { submitted: [], alreadyKnown: [{ submissionId: id }], failed: [], run: null },
    ]);
    expect(triggers).toHaveLength(1);
  });

  it("lar høyst ti innsendinger vente samtidig", async () => {
    for (let index = 0; index < 9; index++) {
      submissions.push(submission(`sub-${index}`, { sourceUrl: page(`Side_${index}`) }));
    }
    expect(await submit(page("Ny_A"), page("Ny_B"))).toEqual({
      ok: false,
      code: "too_many_waiting",
      waiting: 9,
    });
    expect(submissions).toHaveLength(9);
    expect(await submit(page("Side_1"), page("Ny_A"))).toMatchObject({ submitted: [{}] });
  });

  it("melder fra om lenker som ikke ble lagret, og kjører de andre", async () => {
    failingUrl = page("Feiler");
    expect(await submit(page("Feiler"), page("Ny_Rett"))).toMatchObject({
      ok: true,
      submitted: [{ url: page("Ny_Rett") }],
      failed: [page("Feiler")],
      run: "sent",
    });
  });
});
