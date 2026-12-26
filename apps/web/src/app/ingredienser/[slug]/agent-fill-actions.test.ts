import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const revalidated: string[] = [];
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => revalidated.push(path) }));
vi.mock("@/lib/supabase/admin-auth", () => ({ assertAdminAction: async () => {} }));

let retracted: string[] = [];
const price = { id: "pris-1", origin: "agent", lookupKey: "7038010000001" };
vi.mock("@etisk-mat/domain", async (original) => ({
  ...(await original<object>()),
  currentPriceSnapshots: (rows: (typeof price)[]) =>
    new Map(rows.map((row) => ["ing-test", row] as const)),
}));
vi.mock("@/lib/supabase/ingredient-price-snapshot", () => ({
  getIngredientPriceSnapshotRepository: () => ({
    listCurrent: async () => [price].filter((row) => !retracted.includes(row.id)),
    isRetracted: async (id: string) => retracted.includes(id),
    retract: async (id: string) => void retracted.push(id),
  }),
}));
vi.mock("@/lib/supabase/ingredient-admin-evidence", () => ({
  getIngredientAdminEvidenceRepository: () => null,
}));
vi.mock("@/lib/agent-api/cancel-fill-review", () => ({
  cancelPendingFillReview: async () => true,
}));
let queueUp = true;
const requeued: Array<{ lookupKey: string | null; reason: string }> = [];
vi.mock("@/lib/agent-api/requeue-removed-fill", () => ({
  requeueRemovedFill: async (input: { lookupKey: string | null; reason: string }) => {
    if (queueUp) requeued.push(input);
    return queueUp;
  },
}));

const { removeAgentFill } = await import("./agent-fill-actions");

const INPUT = {
  ingredientId: "ing-test",
  slug: "test",
  dimension: "price" as const,
  expected: "pris-1",
  comment: "Feil vare",
};

beforeEach(() => {
  retracted = [];
  requeued.length = 0;
  revalidated.length = 0;
  queueUp = true;
});

describe("removeAgentFill", () => {
  it("fjerner verdien og bestiller en ny fylling med det forkastede valget", async () => {
    expect(await removeAgentFill(INPUT)).toEqual({ ok: true });
    expect(retracted).toEqual(["pris-1"]);
    expect(requeued).toMatchObject([
      { lookupKey: "7038010000001", reason: "Fjernet av redaktør: Feil vare" },
    ]);
    expect(revalidated).toContain("/ingredienser/test");
  });

  it("mister ikke det forkastede valget når køen feiler etter fjerningen", async () => {
    queueUp = false;
    const first = await removeAgentFill(INPUT);
    expect(first).toMatchObject({ ok: false, removed: { lookupKey: "7038010000001" } });
    // Siden tegnes ikke på nytt, så modulen med feilmeldingen og kommentaren står.
    expect(revalidated).toEqual([]);

    queueUp = true;
    const removed = first.ok ? undefined : first.removed;
    expect(await removeAgentFill({ ...INPUT, removed })).toEqual({ ok: true });
    expect(requeued).toMatchObject([{ lookupKey: "7038010000001" }]);
    expect(retracted).toEqual(["pris-1"]);
  });

  it("fjerner ingenting når et nytt forsøk bare gjelder bestillingen", async () => {
    await removeAgentFill({ ...INPUT, removed: { lookupKey: "gammelt-valg" } });
    expect(retracted).toEqual([]);
    expect(requeued).toMatchObject([{ lookupKey: "gammelt-valg" }]);
  });
});
