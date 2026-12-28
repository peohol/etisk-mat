import { beforeEach, describe, expect, it, vi } from "vitest";
import { MASS_UNAVAILABLE } from "@etisk-mat/agent-api";
import { Ingredient, type IngredientDataBorrow } from "@etisk-mat/domain";
import {
  matvaretabellenTestSnapshot,
  nutritionSnapshotData,
  type SnapshotUse,
} from "@etisk-mat/matvaretabellen";
import { expandBorrowsFor, type BorrowExpansion } from "@/data/ingredient-data-borrow";

vi.mock("server-only", () => ({}));

const state: { expansion: BorrowExpansion | null } = { expansion: null };
vi.mock("@/lib/supabase/ingredient-data-borrow", () => ({
  loadBorrowExpansionStrict: async () => state.expansion,
  loadActiveBorrowExpansion: async () => state.expansion,
}));

const { currentMassFor } = await import("./current-mass");

const TS = "2026-12-26T00:00:00.000Z";
const ingredient = (canonicalName: string, overrides: Partial<Ingredient> = {}) =>
  Ingredient.parse({
    id: "ing-vekttest",
    canonicalName,
    slug: "vekttest",
    category: "annet",
    evidenceIds: [],
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  });

function storedRow(
  ingredientName: string,
  foodId: string,
  nutritionMatch: "same_food" | "proxy" = "same_food",
  usedFor: SnapshotUse = "nutrition",
) {
  const id = "00000000-0000-4000-8000-000000000700";
  const row = matvaretabellenTestSnapshot.rows.find((r) => r.raw.foodId === foodId)!;
  const data = nutritionSnapshotData({
    id,
    ingredientId: "ing-vekttest",
    ingredientName,
    foodId,
    row,
    lookupKey: `mvt:${foodId}`,
    rationale: "Test.",
    nutritionMatch,
    usedFor,
  });
  return { id, ingredientId: "ing-vekttest", ...data };
}

// Tallene er lest direkte fra Matvaretabellen og FAO/INFOODS, ikke regnet ut av koden.
describe("currentMassFor (vekten i get_ingredient, #700)", () => {
  beforeEach(() => {
    state.expansion = expandBorrowsFor([]);
  });

  it("viser vekten fra en lagret rad med kilde og porsjonsmål", async () => {
    // Feta 01.188: 1 dl = 60 g, 1 stk = 200 g.
    state.expansion = expandBorrowsFor([], [storedRow("Testost", "01.188")]);
    const mass = await currentMassFor(ingredient("Testost"));
    expect(mass).toMatchObject({
      densityGramPerMl: { value: 0.6, source: "Matvaretabellen", standIn: false, confidence: 0.85 },
      gramPerPiece: { value: 200, source: "Matvaretabellen", standIn: false },
    });
    expect("densityGramPerMl" in mass && mass.densityGramPerMl?.basis).toContain("01.188");
  });

  it("merker en vekt fra en stedfortreder, og tar ikke stykkvekten derfra", async () => {
    state.expansion = expandBorrowsFor([], [storedRow("Testost", "01.188", "proxy")]);
    expect(await currentMassFor(ingredient("Testost"))).toMatchObject({
      densityGramPerMl: { value: 0.6, standIn: true, confidence: 0.4 },
      gramPerPiece: null,
    });
  });

  it("en lånt vekt fyller bare det ingrediensens egen rad mangler, og næringen er urørt (#723)", async () => {
    // Hvitløk 06.038 har bare stykkvekter: 1 stk = 45 g. Gul løk: 1 dl = 55 g og 1 stk = 160 g.
    const own = storedRow("Testlauk", "06.038");
    state.expansion = expandBorrowsFor(
      [],
      [
        own,
        storedRow("Testlauk", "06.042", "proxy", "volume_weight"),
        storedRow("Testlauk", "06.042", "proxy", "piece_weight"),
      ],
    );
    expect(await currentMassFor(ingredient("Testlauk"))).toMatchObject({
      densityGramPerMl: {
        value: 0.55,
        source: "Matvaretabellen",
        basis: expect.stringContaining("«Løk, gul, norsk, rå»"),
        standIn: true,
      },
      gramPerPiece: { value: 45, standIn: false },
    });
    expect(state.expansion.borrowedHealthEvidenceByIngredientId.get("ing-vekttest")).toBe(
      own.evidence,
    );
  });

  it("en lånt skivevekt vises som lånt, og en egen skivevekt går foran (#922)", async () => {
    // Loff 05.060: 1 skive = 40 g. Agurk 06.010: 1 skive = 6 g og 1 stk = 325 g.
    const lent = storedRow("Testbrød", "05.060", "proxy", "slice_weight");
    state.expansion = expandBorrowsFor([], [lent]);
    expect(await currentMassFor(ingredient("Testbrød"))).toMatchObject({
      gramPerSlice: { value: 40, source: "Matvaretabellen", standIn: true },
      gramPerPiece: null,
    });
    state.expansion = expandBorrowsFor([], [storedRow("Testbrød", "06.010"), lent]);
    expect(await currentMassFor(ingredient("Testbrød"))).toMatchObject({
      gramPerSlice: { value: 6, standIn: false },
    });
  });

  it("lønnesirup viser sin egen tetthet fra FAO, ikke stedfortrederens", async () => {
    // Sukker 09.002 har 1 dl = 90 g; FAO «Syrup, maple» har 1,32 g/ml.
    state.expansion = expandBorrowsFor([], [storedRow("Lønnesirup", "09.002", "proxy")]);
    const mass = await currentMassFor(ingredient("Lønnesirup"));
    expect(mass).toMatchObject({ densityGramPerMl: { value: 1.32, standIn: false } });
    expect("densityGramPerMl" in mass && mass.densityGramPerMl).toMatchObject({
      source: expect.stringContaining("FAO"),
      basis: expect.stringContaining("Syrup, maple"),
    });
  });

  it("viser hvem en lånt tetthet kommer fra", async () => {
    // Sitronsaft 06.729: 1 dl = 100 g.
    const borrow: IngredientDataBorrow = {
      ingredientId: "ing-vekttest",
      densityFromId: "ing-mvt-sitronsaft",
      rationale: "Test.",
    };
    state.expansion = expandBorrowsFor([borrow]);
    expect(await currentMassFor(ingredient("Testsaft"))).toMatchObject({
      densityGramPerMl: {
        value: 1,
        source: "Matvaretabellen",
        basis: expect.stringMatching(/^Lånt fra «Sitronsaft.*»\. /),
        standIn: true,
        confidence: 0.4,
      },
    });
  });

  it("en egen vekt uten kilde vises uten kilde, og går foran raden", async () => {
    state.expansion = expandBorrowsFor([], [storedRow("Testost", "01.188")]);
    expect(await currentMassFor(ingredient("Testost", { densityGramPerMl: 0.5 }))).toMatchObject({
      densityGramPerMl: { value: 0.5, source: null, basis: null },
    });
  });

  it("skiller manglende vekt fra en lesefeil", async () => {
    expect(await currentMassFor(ingredient("Testost"))).toEqual({
      densityGramPerMl: null,
      gramPerPiece: null,
      gramPerSlice: null,
    });
    state.expansion = null;
    expect(await currentMassFor(ingredient("Testost"))).toEqual(MASS_UNAVAILABLE);
  });
});
