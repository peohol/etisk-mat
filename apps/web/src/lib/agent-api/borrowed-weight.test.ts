import { beforeEach, describe, expect, it, vi } from "vitest";
import { matvaretabellenImport, matvaretabellenTestSnapshot } from "@etisk-mat/matvaretabellen";
import type * as Matvaretabellen from "@etisk-mat/matvaretabellen";
import { SEED_BORROW_EXPANSION, type BorrowExpansion } from "@/data/ingredient-data-borrow";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const state: { expansion: BorrowExpansion | null; inserted: Record<string, unknown>[] } = {
  expansion: null,
  inserted: [],
};
vi.mock("@/lib/supabase/ingredient-data-borrow", () => ({
  loadBorrowExpansionStrict: async () => state.expansion,
}));
vi.mock("@/lib/supabase/ingredient-nutrition-snapshots", () => ({
  getIngredientNutritionSnapshotRepository: () => ({
    insert: async (snapshot: Record<string, unknown>) => state.inserted.push(snapshot),
  }),
}));
vi.mock("./gap-fill-price", () => ({
  findIngredient: async (slug: string) =>
    matvaretabellenImport.ingredients.find((item) => item.slug === slug || item.id === slug),
}));
vi.mock("@etisk-mat/matvaretabellen", async (original) => ({
  ...(await original<typeof Matvaretabellen>()),
  acquireNutritionSnapshot: async (foodId: string) => {
    const row = matvaretabellenTestSnapshot.rows.find((item) => item.raw.foodId === foodId);
    return row
      ? {
          ok: true,
          foodName: row.raw.foodName,
          row,
          sourceCodes: matvaretabellenTestSnapshot._meta.sourceCodes,
        }
      : { ok: false, code: "not_found", message: "Finnes ikke." };
  },
}));

const { createWebBorrowedWeightPort } = await import("./borrowed-weight");
const port = createWebBorrowedWeightPort();
const garlicFromOnion = { ingredient: "hvitlok", measure: "volume", foodId: "06.042" } as const;

// Tallene er lest i Matvaretabellen: gul løk 1 dl = 55 g, agurk 1 dl = 55 g.
describe("lånt vekt fra en lignende matvare (#723)", () => {
  beforeEach(() => {
    state.expansion = SEED_BORROW_EXPANSION;
    state.inserted = [];
  });

  it("hvitløk låner bare vekten per volum fra løk", async () => {
    expect(await port.preview(garlicFromOnion)).toMatchObject({
      ok: true,
      proposal: {
        ingredient: { id: "ing-mvt-hvitlok" },
        weights: { densityGramPerMl: 0.55 },
        basis: expect.arrayContaining(["1 desiliter = 55 g"]),
      },
    });
    expect(state.inserted).toEqual([]);
  });

  it("egen vekt går foran, og en matvare uten målet kan ikke låne det ut", async () => {
    // Løk har egen vekt per volum; hvitløk har vekt per stykk og per fedd, men ikke per volum.
    expect(
      await port.preview({ ingredient: "lok", measure: "volume", foodId: "06.010" }),
    ).toMatchObject({ ok: false, code: "already_covered" });
    const garlic = matvaretabellenTestSnapshot.rows.find((r) => r.raw.foodName === "Hvitløk, rå")!;
    expect(
      await port.preview({ ingredient: "tomat", measure: "volume", foodId: garlic.raw.foodId }),
    ).toMatchObject({ ok: false, code: "invalid_lookup" });
    // Agurk har vekt både per stykk og per skive, og hvert lån gir bare den ene.
    const cucumber = async (measure: "piece" | "slice") => {
      const found = await port.preview({ ingredient: "vann", measure, foodId: "06.010" });
      return found.ok ? found.proposal.weights : found;
    };
    expect(await cucumber("piece")).toEqual({ gramPerPiece: 325 });
    expect(await cucumber("slice")).toEqual({ gramPerCountedUnit: { skive: 6 } });
    // Loff har sin egen skivevekt, og løk har ingen å låne bort.
    expect(
      await port.preview({ ingredient: "loff", measure: "slice", foodId: "06.010" }),
    ).toMatchObject({ ok: false, code: "already_covered" });
    expect(
      await port.preview({ ingredient: "vann", measure: "slice", foodId: "06.042" }),
    ).toMatchObject({ ok: false, code: "invalid_lookup" });
    expect(await port.preview({ ...garlicFromOnion, foodId: "99.999" })).toMatchObject({
      code: "invalid_lookup",
    });
  });

  it("lagrer bare vektene som ble kontrollert, og ingenting når databasen ikke kan leses", async () => {
    const meta = { rationale: "Samme oppdeling.", createdBy: "arbeid (kontrollert av kontroll)" };
    expect(
      await port.store({ ...garlicFromOnion, ...meta, expected: { densityGramPerMl: 0.6 } }),
    ).toMatchObject({ ok: false, code: "stale_proposal" });
    const approved = { ...garlicFromOnion, ...meta, expected: { densityGramPerMl: 0.55 } };
    state.expansion = null;
    expect(await port.store(approved)).toMatchObject({ ok: false, code: "unavailable" });
    expect(state.inserted).toEqual([]);
    state.expansion = SEED_BORROW_EXPANSION;
    expect(await port.store(approved)).toEqual({ ok: true });
    expect(state.inserted).toEqual([
      expect.objectContaining({
        ingredientId: "ing-mvt-hvitlok",
        foodId: "06.042",
        usedFor: "volume_weight",
        nutritionMatch: "proxy",
      }),
    ]);
  });
});
