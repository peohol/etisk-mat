import { describe, expect, it } from "vitest";
import type { Clarification } from "@etisk-mat/domain";
import type { BorrowedWeightPort } from "./borrowedWeight";
import { taskTarget, type ClarificationPort } from "./clarification";
import { dispatch } from "./dispatch";
import { fakePorts, KEY_FOR, memoryQueue } from "./testPorts";

const TOKEN = "5d2f0c1a-7b3e-4f6a-9c8d-1e2f3a4b5c6d";
const RULE = {
  id: "64783367-0717-43c8-be17-6f11618b8df8",
  status: "decided",
  title: "Kan vi låne vekt fra en lignende matvare?",
  answer: "Ja, merket som lånt.",
  options: [
    { label: "Ja", consequence: "Bare vekten lånes.", grants: ["borrow_weight"] },
    { label: "Nei", consequence: "Hver vare avklares." },
  ],
  chosenOption: 0,
  scope: { taskKinds: ["resolve_recipe_issue", "quality_check", "review_ingredient"] },
} as unknown as Clarification;

type StoreInput = Parameters<BorrowedWeightPort["store"]>[0];

function setup(
  rules: Clarification[] = [RULE],
  storeResult?: Awaited<ReturnType<BorrowedWeightPort["store"]>>,
) {
  const base = fakePorts();
  const { queue, tasks } = memoryQueue(base.ports.queue);
  const stored: StoreInput[] = [];
  const borrowedWeights: BorrowedWeightPort = {
    preview: async ({ foodId }) => ({
      ok: true,
      proposal: {
        ingredient: { id: "ing-mvt-hvitlok", slug: "hvitlok", name: "Hvitløk" },
        foodId,
        foodName: "Løk, gul, norsk, rå",
        weights: { densityGramPerMl: 0.55 },
        basis: ["1 dl = 55 g"],
      },
    }),
    store: async (input) => {
      stored.push(input);
      return storeResult ?? { ok: true };
    },
  };
  const ports = {
    ...base.ports,
    queue,
    borrowedWeights,
    clarifications: {
      list: async ({ statuses }: { statuses: string[] }) =>
        rules.filter((rule) => statuses.includes(rule.status)),
    } as unknown as ClarificationPort,
  };
  const propose = (lookupKey = "mvt:06.042") =>
    dispatch(ports, KEY_FOR.kunnskap, {
      action: "propose_borrowed_weight",
      input: {
        ingredient: "hvitlok",
        measure: "volume",
        lookupKey,
        rationale: "Hakket løk pakker seg som hakket hvitløk.",
      },
    });
  const review = (verdict: "approve" | "reject", key = KEY_FOR.kontroll) => {
    const task = [...tasks.values()].find((item) => item.kind === "quality_check")!;
    tasks.set(task.id, { ...task, status: "claimed", claimToken: TOKEN });
    return dispatch(ports, key, {
      action: "review_borrowed_weight",
      input: { taskId: task.id, claimToken: TOKEN, verdict, reason: "Samme form og oppdeling." },
    });
  };
  return { propose, review, stored, tasks, ports };
}

describe("lånt vekt fra en lignende matvare (ADR 0184 pkt. 15, #723)", () => {
  it("forslaget går til kontroll med regelen og målet, og lagres først når det er godkjent", async () => {
    const { propose, review, stored, tasks } = setup();
    expect(await propose()).toMatchObject({
      ok: true,
      data: { weights: { densityGramPerMl: 0.55 } },
    });
    expect([...tasks.values()]).toEqual([
      expect.objectContaining({
        kind: "quality_check",
        subjectId: "ing-mvt-hvitlok",
        subjectDetail: "volume_weight",
        payload: expect.objectContaining({
          foodName: "Løk, gul, norsk, rå",
          basis: ["1 dl = 55 g"],
          grantingRule: expect.objectContaining({ id: RULE.id }),
        }),
      }),
    ]);
    expect(stored).toEqual([]);
    expect(await propose()).toMatchObject({ ok: false, code: "proposal_pending" });

    expect(await review("approve", KEY_FOR.kunnskap)).toMatchObject({ ok: false });
    expect(stored).toEqual([]);
    expect(await review("approve")).toMatchObject({ ok: true, data: { verdict: "approve" } });
    expect(stored).toEqual([
      expect.objectContaining({
        ingredient: "ing-mvt-hvitlok",
        measure: "volume",
        foodId: "06.042",
        expected: { densityGramPerMl: 0.55 },
        createdBy: "tråd A (kontrollert av kontroll)",
      }),
    ]);
  });

  it("uten regel, eller med noe annet enn en matvarekode, blir det ikke noe forslag", async () => {
    const without = setup([]);
    expect(await without.propose()).toMatchObject({ ok: false, code: "no_rule" });
    expect(without.tasks.size).toBe(0);
    expect(await setup().propose("0,55")).toMatchObject({ ok: false, code: "invalid_lookup" });
  });

  it("kontrolløren ser også reglene som bare gjelder oppskriftsproblemer", async () => {
    const { propose, tasks, ports } = setup();
    await propose();
    expect(await taskTarget(ports, [...tasks.values()][0]!)).toMatchObject({
      taskKind: "quality_check",
      reviewedTaskKind: "resolve_recipe_issue",
    });
  });

  it("underkjent og utdatert forslag lagrer ingenting", async () => {
    const rejected = setup();
    await rejected.propose();
    expect(await rejected.review("reject")).toMatchObject({ data: { verdict: "reject" } });
    expect(rejected.stored).toEqual([]);

    const stale = setup([RULE], { ok: false, code: "already_covered", message: "Har egen vekt." });
    await stale.propose();
    expect(await stale.review("approve")).toMatchObject({
      data: { verdict: "stale", reason: "Har egen vekt." },
    });
    const unavailable = setup([RULE], { ok: false, code: "unavailable", message: "Prøv igjen." });
    await unavailable.propose();
    expect(await unavailable.review("approve")).toMatchObject({ ok: false, code: "unavailable" });
    expect([...unavailable.tasks.values()][0]?.status).toBe("claimed");
  });
});
