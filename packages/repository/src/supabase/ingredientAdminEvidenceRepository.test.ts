import { describe, expect, it } from "vitest";
import type { EvidenceItem } from "@etisk-mat/domain";
import { SupabaseIngredientAdminEvidenceRepository } from "./ingredientAdminEvidenceRepository";
import type {
  IngredientAdminEvidenceRow,
  IngredientAdminEvidenceRowStore,
} from "./ingredientAdminEvidenceStore";

function priceEvidence(overrides: Partial<EvidenceItem> = {}): EvidenceItem {
  return {
    id: "ev-admin-ing-mvt-ingefar-nok-per_kg",
    subjectType: "ingredient",
    subjectId: "ing-mvt-ingefar",
    claim: "Admin-innlagt pris",
    dimension: "price",
    value: 89,
    valueUnit: "nok",
    valueBasis: "per_kg",
    source: {
      id: "srcm-admin-ing-mvt-ingefar-nok-per_kg",
      sourceType: "manual_entry",
      title: "Kassalapp",
      retrievedAt: "2026-07-01T12:00:00.000Z",
    },
    confidence: 0.6,
    retrievedAt: "2026-07-01T12:00:00.000Z",
    ...overrides,
  } as EvidenceItem;
}

function fakeStore(): {
  store: IngredientAdminEvidenceRowStore;
  replaced: Array<{ subjectId: string; dimension: string; items: readonly EvidenceItem[] }>;
} {
  const replaced: Array<{ subjectId: string; dimension: string; items: readonly EvidenceItem[] }> =
    [];
  const rows: IngredientAdminEvidenceRow[] = [];
  return {
    replaced,
    store: {
      async replaceForSubjectDimension(subjectId, dimension, items) {
        replaced.push({ subjectId, dimension, items });
      },
      async deleteForSubjectDimension() {},
      async selectAll() {
        return rows;
      },
    },
  };
}

describe("SupabaseIngredientAdminEvidenceRepository.replaceFor", () => {
  it("validerer og skriver bevis bundet til ingrediensen + dimensjonen", async () => {
    const { store, replaced } = fakeStore();
    const repo = new SupabaseIngredientAdminEvidenceRepository(store);
    const result = await repo.replaceFor("ing-mvt-ingefar", "price", [priceEvidence()]);
    expect(result).toHaveLength(1);
    expect(replaced[0]?.subjectId).toBe("ing-mvt-ingefar");
  });

  it("avviser et bevis for en annen ingrediens", async () => {
    const { store } = fakeStore();
    const repo = new SupabaseIngredientAdminEvidenceRepository(store);
    await expect(
      repo.replaceFor("ing-annen", "price", [priceEvidence()]),
    ).rejects.toThrow(/ing-annen/);
  });

  it("avviser et bevis for feil dimensjon", async () => {
    const { store } = fakeStore();
    const repo = new SupabaseIngredientAdminEvidenceRepository(store);
    await expect(
      repo.replaceFor("ing-mvt-ingefar", "environment", [priceEvidence()]),
    ).rejects.toThrow(/dimensjon/);
  });

  it("avviser ugyldig bevis-input (Zod)", async () => {
    const { store } = fakeStore();
    const repo = new SupabaseIngredientAdminEvidenceRepository(store);
    await expect(repo.replaceFor("ing-mvt-ingefar", "price", [{ bogus: true }])).rejects.toThrow();
  });
});
