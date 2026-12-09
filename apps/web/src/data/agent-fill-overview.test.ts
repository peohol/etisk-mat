import { describe, expect, it } from "vitest";
import type { AgentTask } from "@etisk-mat/domain";
import {
  ADMIN_APPROVAL_RETIRED_DIMENSIONS,
  AGENT_FILL_OVERVIEW_DIMENSIONS,
  buildAgentFillOverview,
} from "./agent-fill-overview";

const BASE: AgentTask = {
  id: "00000000-0000-4000-8000-000000000001",
  kind: "fill_gap",
  subjectType: "ingredient",
  subjectId: "ing-dill",
  subjectDetail: "environment",
  payload: { name: "Dill", slug: "dill" },
  status: "done",
  priority: 0,
  attempts: 1,
  maxAttempts: 3,
  claimToken: null,
  claimedBy: null,
  leaseExpiresAt: null,
  blockedReason: null,
  result: { fill: { lookupKey: "Other Vegetables" } },
  lastNote: null,
  createdBy: "arbeid",
  createdAt: "2026-12-09T02:00:00.000Z",
  updatedAt: "2026-12-09T02:00:00.000Z",
  completedAt: "2026-12-09T02:10:00.000Z",
};

function task(overrides: Partial<AgentTask>): AgentTask {
  return { ...BASE, ...overrides };
}

describe("buildAgentFillOverview", () => {
  it("kobler fyllinger til kontrollens utfall og skiller ut fastlåste og pågående", () => {
    const dill = task({});
    const basil = task({
      id: "00000000-0000-4000-8000-000000000002",
      subjectId: "ing-basilikum",
      payload: { name: "Basilikum", slug: "basilikum" },
      completedAt: "2026-12-09T02:20:00.000Z",
    });
    const milk = task({
      id: "00000000-0000-4000-8000-000000000003",
      subjectId: "ing-kjernemelk",
      subjectDetail: "welfare",
      payload: { name: "Kjernemelk", slug: "kjernemelk" },
      result: { fill: { lookupKey: "melkeku" } },
      completedAt: "2026-12-09T02:05:00.000Z",
    });
    const review = (
      id: string,
      fillTaskId: string,
      verdict: string | null,
      detail = "environment",
    ) =>
      task({
        id,
        kind: "quality_check",
        subjectDetail: detail,
        payload: { fillTaskId },
        status: verdict ? "done" : "pending",
        result: verdict ? { review: { verdict, reason: "Urter er ærlige hull." } } : null,
      });
    const overview = buildAgentFillOverview(
      [
        dill,
        basil,
        milk,
        review("00000000-0000-4000-8000-000000000011", dill.id, "approve"),
        review("00000000-0000-4000-8000-000000000012", basil.id, "reject"),
        review("00000000-0000-4000-8000-000000000013", milk.id, null, "welfare"),
        task({ id: "00000000-0000-4000-8000-000000000021", status: "blocked", result: null }),
        task({ id: "00000000-0000-4000-8000-000000000022", status: "pending", result: null }),
        task({ id: "00000000-0000-4000-8000-000000000023", subjectDetail: "price" }),
      ],
      ["environment", "welfare"],
    );

    expect(overview.filled.map((row) => [row.name, row.choice, row.review])).toEqual([
      ["Basilikum", "Klima- og miljøtall er lagt inn fra en godkjent kilde.", "rejected"],
      ["Dill", "Klima- og miljøtall er lagt inn fra en godkjent kilde.", "approved"],
      ["Kjernemelk", "Dyret ingrediensen kommer fra: ku (kumelk).", "awaiting_review"],
    ]);
    // Aldri rå oppslagsnøkler i admin.
    expect(overview.filled.some((row) => /Other Vegetables|melkeku/.test(row.choice))).toBe(false);
    expect(overview.filled[0]?.reviewReason).toBe("Urter er ærlige hull.");
    expect(overview.filled[1]?.reviewReason).toBeNull();
    expect(overview.stuck).toHaveLength(1);
    expect(overview.inProgress).toBe(1);
  });

  it("begrenser antall viste fyllinger", () => {
    const tasks = Array.from({ length: 5 }, (_, index) =>
      task({ id: `00000000-0000-4000-8000-00000000010${index}` }),
    );
    expect(buildAgentFillOverview(tasks, ["environment"], { limit: 2 }).filled).toHaveLength(2);
  });

  it("viser ikke fastlåste oppgaver for hull som er fylt senere", () => {
    const stuck = task({ status: "blocked", result: null });
    expect(
      buildAgentFillOverview([stuck], ["environment"], { openGapKeys: new Set() }).stuck,
    ).toEqual([]);
    expect(
      buildAgentFillOverview([stuck], ["environment"], {
        openGapKeys: new Set(["ing-dill::environment"]),
      }).stuck,
    ).toHaveLength(1);
  });

  it("admin-godkjenningen er avviklet for klima, dyrevelferd, næring og pris", () => {
    expect([...ADMIN_APPROVAL_RETIRED_DIMENSIONS].sort()).toEqual([
      "environment",
      "nutrition",
      "price",
      "welfare",
    ]);
  });

  it("automatisk pris vises uten strekkoder", () => {
    const price = task({
      subjectDetail: "price",
      result: { fill: { lookupKey: "7038010000737" } },
    });
    const [row] = buildAgentFillOverview([price], AGENT_FILL_OVERVIEW_DIMENSIONS).filled;
    expect(row?.choice).toBe("Pris lagt inn fra butikkpriser.");
    expect(row?.choice).not.toMatch(/\d{8,}/);
  });

  it("næringslån vises med utlånerens navn, aldri en rå id", () => {
    const borrow = task({
      subjectDetail: "nutrition",
      result: { fill: { lookupKey: "ing-yoghurt" } },
    });
    const [row] = buildAgentFillOverview([borrow], AGENT_FILL_OVERVIEW_DIMENSIONS).filled;
    expect(row?.choice).toBe("Næringsinnhold lånt fra «Yoghurt naturell».");
    const unknown = task({ subjectDetail: "nutrition", result: { fill: { lookupKey: "ing-x" } } });
    expect(
      buildAgentFillOverview([unknown], AGENT_FILL_OVERVIEW_DIMENSIONS).filled[0]?.choice,
    ).toBe("Næringsinnhold lånt fra en lignende ingrediens.");
  });
});
