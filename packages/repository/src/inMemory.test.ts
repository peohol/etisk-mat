import { describe, expect, it } from "vitest";
import { Ingredient, ProvenanceRun } from "@etisk-mat/domain";
import { InMemoryRepository } from "./inMemory";
import { DuplicateEntityError, EntityNotFoundError, RepositoryValidationError } from "./errors";

const TS = "2026-06-07T00:00:00.000Z";

function makeIngredient(overrides: Record<string, unknown> = {}) {
  return {
    id: "ing-1",
    canonicalName: "Havregryn",
    slug: "havregryn",
    category: "korn",
    evidenceIds: [],
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  };
}

describe("InMemoryRepository – validering ved lagring", () => {
  it("lagrer gyldige data og fyller inn defaults", async () => {
    const repo = new InMemoryRepository(Ingredient, { name: "Ingredient" });
    const saved = await repo.save(makeIngredient());
    expect(saved.id).toBe("ing-1");
    expect(saved.status).toBe("draft");
    expect(saved.isExampleData).toBe(false);
    expect(await repo.findById("ing-1")).not.toBeNull();
    expect(await repo.list()).toHaveLength(1);
  });

  it("isolerer lagret tilstand fra mutasjon via returnerte referanser", async () => {
    const repo = new InMemoryRepository(Ingredient, { name: "Ingredient" });
    const saved = await repo.save(makeIngredient({ evidenceIds: ["ev-1"] }));

    // Muter den returnerte verdien direkte.
    saved.evidenceIds.length = 0;
    saved.canonicalName = "Endret utenfra";

    const reloaded = await repo.getById("ing-1");
    expect(reloaded.evidenceIds).toEqual(["ev-1"]);
    expect(reloaded.canonicalName).toBe("Havregryn");

    // En verdi hentet via list() skal heller ikke kunne endre lageret.
    const [fromList] = await repo.list();
    fromList!.canonicalName = "Endret igjen";
    expect((await repo.getById("ing-1")).canonicalName).toBe("Havregryn");
  });

  it("avviser ugyldige data med RepositoryValidationError og lagrer ingenting", async () => {
    const repo = new InMemoryRepository(Ingredient, { name: "Ingredient" });
    await expect(repo.save({ id: "x", canonicalName: "" })).rejects.toBeInstanceOf(
      RepositoryValidationError,
    );
    expect(await repo.list()).toHaveLength(0);
  });

  it("hindrer duplikat save, men tillater upsert", async () => {
    const repo = new InMemoryRepository(Ingredient, { name: "Ingredient" });
    await repo.save(makeIngredient());
    await expect(repo.save(makeIngredient())).rejects.toBeInstanceOf(DuplicateEntityError);

    const updated = await repo.upsert(makeIngredient({ canonicalName: "Havregryn, fin" }));
    expect(updated.canonicalName).toBe("Havregryn, fin");
    expect(await repo.list()).toHaveLength(1);
  });

  it("getById kaster EntityNotFoundError for ukjent id", async () => {
    const repo = new InMemoryRepository(Ingredient, { name: "Ingredient" });
    await expect(repo.getById("mangler")).rejects.toBeInstanceOf(EntityNotFoundError);
    expect(await repo.findById("mangler")).toBeNull();
  });
});

describe("InMemoryRepository – håndhever domeneinvarianter (publiseringsport)", () => {
  it("kan ikke lagre eksempeldata som published", async () => {
    const repo = new InMemoryRepository(Ingredient, { name: "Ingredient" });
    await expect(
      repo.save(
        makeIngredient({ status: "published", isExampleData: true, evidenceIds: ["ev-1"] }),
      ),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
    expect(await repo.list()).toHaveLength(0);
  });

  it("kan ikke lagre published ingrediens uten bevis (kilde)", async () => {
    const repo = new InMemoryRepository(Ingredient, { name: "Ingredient" });
    await expect(repo.save(makeIngredient({ status: "published" }))).rejects.toBeInstanceOf(
      RepositoryValidationError,
    );
  });

  it("lagrer en gyldig published ingrediens med bevis", async () => {
    const repo = new InMemoryRepository(Ingredient, { name: "Ingredient" });
    const saved = await repo.save(
      makeIngredient({ status: "published", evidenceIds: ["ev-1"], isExampleData: false }),
    );
    expect(saved.status).toBe("published");
  });
});

describe("InMemoryRepository – ProvenanceRun", () => {
  it("lagrer en gyldig ProvenanceRun", async () => {
    const repo = new InMemoryRepository(ProvenanceRun, { name: "ProvenanceRun" });
    const saved = await repo.save({
      id: "run-1",
      runType: "scoring",
      status: "succeeded",
      createdBy: "agent",
      startedAt: TS,
      completedAt: TS,
      outputHash: "hash-1",
    });
    expect(saved.id).toBe("run-1");
    expect(saved.status).toBe("succeeded");
    expect(await repo.getById("run-1")).toEqual(saved);
  });

  it("avviser en succeeded ProvenanceRun uten outputHash", async () => {
    const repo = new InMemoryRepository(ProvenanceRun, { name: "ProvenanceRun" });
    await expect(
      repo.save({
        id: "run-2",
        runType: "scoring",
        status: "succeeded",
        createdBy: "agent",
        startedAt: TS,
      }),
    ).rejects.toBeInstanceOf(RepositoryValidationError);
  });
});
