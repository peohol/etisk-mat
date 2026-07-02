import { describe, expect, it } from "vitest";
import { RepositoryValidationError } from "../errors";
import { SupabaseEntityImageRepository } from "./entityImageRepository";
import {
  fromEntityImageRow,
  type EntityImageRow,
  type EntityImageRowStore,
} from "./entityImageRow";

class FakeStore implements EntityImageRowStore {
  upsertCalls: unknown[] = [];
  deleteCalls: { entityType: string; entityId: string }[] = [];
  stored: EntityImageRow[] = [];

  async upsertImage(image: unknown): Promise<void> {
    this.upsertCalls.push(image);
  }

  async deleteImage(entityType: string, entityId: string): Promise<void> {
    this.deleteCalls.push({ entityType, entityId });
  }

  async selectAll(): Promise<EntityImageRow[]> {
    return this.stored;
  }
}

const validManual = {
  entityType: "recipe",
  entityId: "recipe-eggerore",
  storagePath: "recipe/recipe-eggerore/abc123.jpg",
  altText: "Eggerøre på tallerken",
  width: 1536,
  height: 1024,
  source: { kind: "manual_upload", uploadedBy: "admin@example.com" },
};

describe("SupabaseEntityImageRepository", () => {
  it("validerer og flater ut source-unionen før skriving", async () => {
    const store = new FakeStore();
    const repo = new SupabaseEntityImageRepository(store);
    await repo.upsert(validManual);
    expect(store.upsertCalls).toHaveLength(1);
    expect(store.upsertCalls[0]).toMatchObject({
      entityType: "recipe",
      entityId: "recipe-eggerore",
      sourceKind: "manual_upload",
      uploadedBy: "admin@example.com",
    });
    // Unionen skal være flatet ut – ikke sendes som nested `source`.
    expect(store.upsertCalls[0]).not.toHaveProperty("source");
  });

  it("flater ut ai_generated med provenanceRunId", async () => {
    const store = new FakeStore();
    const repo = new SupabaseEntityImageRepository(store);
    await repo.upsert({
      ...validManual,
      source: { kind: "ai_generated", provenanceRunId: "run-image-1" },
    });
    expect(store.upsertCalls[0]).toMatchObject({
      sourceKind: "ai_generated",
      provenanceRunId: "run-image-1",
    });
    expect(store.upsertCalls[0]).not.toHaveProperty("uploadedBy");
  });

  it("avviser ugyldig input før noe når lagringslaget", async () => {
    const store = new FakeStore();
    const repo = new SupabaseEntityImageRepository(store);
    await expect(repo.upsert({ ...validManual, width: 0 })).rejects.toBeInstanceOf(
      RepositoryValidationError,
    );
    await expect(
      repo.upsert({ ...validManual, source: { kind: "ai_generated" } }),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
    expect(store.upsertCalls).toHaveLength(0);
  });

  it("delete videresender nøkkelen", async () => {
    const store = new FakeStore();
    const repo = new SupabaseEntityImageRepository(store);
    await repo.delete("ingredient", "ing-mvt-egg");
    expect(store.deleteCalls).toEqual([{ entityType: "ingredient", entityId: "ing-mvt-egg" }]);
  });

  it("list mapper rader tilbake til domeneform (begge kildetyper)", async () => {
    const store = new FakeStore();
    store.stored = [
      {
        entity_type: "recipe",
        entity_id: "recipe-eggerore",
        storage_path: "recipe/recipe-eggerore/abc123.jpg",
        alt_text: null,
        width: 1536,
        height: 1024,
        source_kind: "manual_upload",
        uploaded_by: null,
        provenance_run_id: null,
        created_at: "2026-07-02T10:00:00Z",
        updated_at: "2026-07-02T10:00:00Z",
      },
      {
        entity_type: "ingredient",
        entity_id: "ing-mvt-egg",
        storage_path: "ingredient/ing-mvt-egg/def456.jpg",
        alt_text: "Egg i kartong",
        width: 1536,
        height: 1024,
        source_kind: "ai_generated",
        uploaded_by: null,
        provenance_run_id: "run-image-1",
        created_at: "2026-07-02T10:00:00Z",
        updated_at: "2026-07-02T10:00:00Z",
      },
    ];
    const repo = new SupabaseEntityImageRepository(store);
    const images = await repo.list();
    expect(images).toHaveLength(2);
    expect(images[0]?.source).toEqual({ kind: "manual_upload" });
    expect(images[1]?.source).toEqual({ kind: "ai_generated", provenanceRunId: "run-image-1" });
    expect(images[1]?.altText).toBe("Egg i kartong");
  });

  it("fromEntityImageRow avviser en ai_generated-rad uten provenance_run_id", () => {
    expect(() =>
      fromEntityImageRow({
        entity_type: "recipe",
        entity_id: "recipe-x",
        storage_path: "recipe/recipe-x/a.jpg",
        alt_text: null,
        width: 10,
        height: 10,
        source_kind: "ai_generated",
        uploaded_by: null,
        provenance_run_id: null,
        created_at: "2026-07-02T10:00:00Z",
        updated_at: "2026-07-02T10:00:00Z",
      }),
    ).toThrow();
  });
});
