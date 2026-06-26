import { describe, expect, it } from "vitest";
import { SupabaseRecipeSubmissionRepository } from "./recipeSubmissionRepository";
import type { RecipeSubmissionRow, RecipeSubmissionRowStore } from "./recipeSubmissionRow";
import { RepositoryError, RepositoryValidationError } from "../errors";

const TS = "2026-06-26T12:00:00.000Z";
const UUID_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

/** Fake store som speiler DB-semantikken (PK på id). */
class FakeStore implements RecipeSubmissionRowStore {
  readonly rows = new Map<string, RecipeSubmissionRow>();
  async insert(row: RecipeSubmissionRow): Promise<void> {
    if (this.rows.has(row.id)) throw new RepositoryError("duplikat id");
    this.rows.set(row.id, row);
  }
  async selectById(id: string): Promise<RecipeSubmissionRow | null> {
    return this.rows.get(id) ?? null;
  }
  async selectAll(): Promise<RecipeSubmissionRow[]> {
    return [...this.rows.values()];
  }
  async updateStatus(id: string, status: string, updatedAt: string): Promise<boolean> {
    const row = this.rows.get(id);
    if (!row) return false;
    this.rows.set(id, { ...row, status, updated_at: updatedAt });
    return true;
  }
  async deleteById(id: string): Promise<boolean> {
    return this.rows.delete(id);
  }
}

function repo(): { repo: SupabaseRecipeSubmissionRepository; store: FakeStore } {
  const store = new FakeStore();
  return { repo: new SupabaseRecipeSubmissionRepository(store), store };
}

describe("SupabaseRecipeSubmissionRepository", () => {
  const valid = {
    id: UUID_A,
    rawText: "Pannekaker\n2 egg, 3 dl melk",
    sourceTitle: "Mormors oppskrift",
    status: "inbox" as const,
    createdAt: TS,
    updatedAt: TS,
  };

  it("create validerer og lagrer en innsending, og mapper kolonner riktig", async () => {
    const { repo: r, store } = repo();
    const saved = await r.create(valid);
    expect(saved.id).toBe(UUID_A);
    const row = store.rows.get(UUID_A)!;
    expect(row.raw_text).toBe("Pannekaker\n2 egg, 3 dl melk");
    expect(row.source_title).toBe("Mormors oppskrift");
    expect(row.source_url).toBeNull();
    expect(row.status).toBe("inbox");
  });

  it("avviser ugyldig input (manglende rawText) med valideringsfeil", async () => {
    const { repo: r } = repo();
    await expect(r.create({ id: UUID_A, createdAt: TS, updatedAt: TS })).rejects.toBeInstanceOf(
      RepositoryValidationError,
    );
  });

  it("avviser ikke-UUID id i produksjonspolicy", async () => {
    const { repo: r } = repo();
    await expect(r.create({ ...valid, id: "sub-1" })).rejects.toBeInstanceOf(RepositoryError);
  });

  it("list returnerer alle innsendinger", async () => {
    const { repo: r } = repo();
    await r.create(valid);
    const all = await r.list();
    expect(all).toHaveLength(1);
    expect(all[0]!.rawText).toContain("Pannekaker");
  });

  it("setStatus flytter innboks-statusen", async () => {
    const { repo: r, store } = repo();
    await r.create(valid);
    const ok = await r.setStatus(UUID_A, "queued", "2026-06-26T13:00:00.000Z");
    expect(ok).toBe(true);
    expect(store.rows.get(UUID_A)!.status).toBe("queued");
  });

  it("setStatus avviser ukjent status", async () => {
    const { repo: r } = repo();
    await r.create(valid);
    // @ts-expect-error – bevisst ugyldig status for å teste vakten
    await expect(r.setStatus(UUID_A, "publish", TS)).rejects.toBeInstanceOf(RepositoryError);
  });

  it("deleteById fjerner en innsending", async () => {
    const { repo: r } = repo();
    await r.create(valid);
    expect(await r.deleteById(UUID_A)).toBe(true);
    expect(await r.findById(UUID_A)).toBeNull();
  });
});
