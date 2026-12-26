import { describe, expect, it } from "vitest";
import { SupabaseIngredientPriceSnapshotRepository } from "./ingredientPriceSnapshotRepository";
import type {
  IngredientPriceSnapshotRow,
  IngredientPriceSnapshotRowStore,
} from "./ingredientPriceSnapshotRow";

const ROW: IngredientPriceSnapshotRow = {
  id: "00000000-0000-4000-8000-000000000001",
  ingredient_id: "ing-mvt-bulgur",
  source_record_id: "src-kassalapp",
  ean: "7038010000737",
  product_name: "Bulgur 1kg",
  store: "Meny",
  nok_per_kg: "36.00",
  nok_per_kg_low: "36",
  nok_per_kg_high: "60",
  band_sample_size: 2,
  currency: "NOK",
  source_price: "36",
  package_weight: "1000",
  package_unit: "g",
  weight_source: "field",
  basis: "weight",
  url: null,
  retrieved_at: "2026-12-09T03:00:00+00:00",
  origin: "agent",
  lookup_key: "7038010000737,7311041013663",
  rationale: "Vanlig hverdagsbulgur.",
  created_by: "tråd A",
  created_at: "2026-12-09T03:00:01+00:00",
  retracted_at: null,
  retracted_reason: null,
};

function memoryStore() {
  const inserted: unknown[] = [];
  const store: IngredientPriceSnapshotRowStore = {
    insertSnapshot: async (snapshot) => {
      inserted.push(snapshot);
      return ROW.id;
    },
    retractSnapshot: async () => true,
    selectCurrent: async () => [ROW],
    selectRetracted: async (id) => (id === ROW.id ? false : null),
  };
  return { store, inserted };
}

describe("SupabaseIngredientPriceSnapshotRepository", () => {
  it("leser merkene for hel og renset vare, og tåler rader uten dem (#645)", async () => {
    const { store } = memoryStore();
    const marked = { ...ROW, item_form: "whole", low_item_form: "edible", high_item_form: null };
    const repo = new SupabaseIngredientPriceSnapshotRepository({
      ...store,
      selectCurrent: async () => [marked, ROW],
    });
    const [withForms, without] = await repo.listCurrent();
    expect(withForms).toMatchObject({ itemForm: "whole", lowItemForm: "edible" });
    expect(withForms).not.toHaveProperty("highItemForm");
    expect(without).not.toHaveProperty("itemForm");
  });

  it("leser rader og gjør numeric-strenger om til tall", async () => {
    const repo = new SupabaseIngredientPriceSnapshotRepository(memoryStore().store);
    const [snapshot] = await repo.listCurrent();
    expect(snapshot).toMatchObject({
      ingredientId: "ing-mvt-bulgur",
      nokPerKg: 36,
      nokPerKgLow: 36,
      nokPerKgHigh: 60,
      packageWeight: 1000,
      origin: "agent",
      retractedAt: null,
    });
  });

  it("validerer før lagring og avviser rader uten begrunnelse", async () => {
    const { store, inserted } = memoryStore();
    const repo = new SupabaseIngredientPriceSnapshotRepository(store);
    const valid = {
      ingredientId: "ing-mvt-bulgur",
      productName: "Bulgur 1kg",
      nokPerKg: 36,
      currency: "NOK",
      packageWeight: 1000,
      packageUnit: "g",
      weightSource: "field",
      basis: "weight",
      retrievedAt: "2026-12-09T03:00:00.000Z",
      sourceRecordId: "src-kassalapp",
      origin: "agent",
      lookupKey: "7038010000737",
      rationale: "Vanlig hverdagsbulgur.",
      createdBy: "tråd A",
    };
    await expect(repo.insert(valid)).resolves.toBe(ROW.id);
    await expect(repo.insert({ ...valid, rationale: "" })).rejects.toThrow();
    expect(inserted).toHaveLength(1);
  });
});
