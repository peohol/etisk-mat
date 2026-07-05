import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isSafePipelineSegment, loadPipelineAdminData, statusNextAction } from "./pipeline-admin";

const TS = "2026-06-13T00:00:00.000Z";

// Egen temp-pipeline-katalog per test (Codex-review, PR #153): testen skal IKKE knyttes til den
// levende data/pipeline-køen, som endrer seg når lasagne-kandidaten avanseres.
let baseDir: string;
async function makePipelineDir(): Promise<string> {
  baseDir = await mkdtemp(path.join(tmpdir(), "pipeline-admin-"));
  for (const sub of ["inbox", "candidates", "evidence", "ingredients"]) {
    await mkdir(path.join(baseDir, sub), { recursive: true });
  }
  return baseDir;
}
async function write(sub: string, name: string, value: unknown): Promise<void> {
  await writeFile(path.join(baseDir, sub, name), JSON.stringify(value, null, 2), "utf8");
}

afterEach(() => {
  // mkdtemp-kataloger ryddes av OS-en; ingen eksplisitt opprydding nødvendig her.
});

describe("isSafePipelineSegment (sti-traverserings-vern for pipeline-lesere)", () => {
  it("godtar vanlige kandidat-/oppskrifts-id-er", () => {
    for (const ok of ["cand-1", "recipe-havregrot", "3f9a1c2e-0000-4000-8000-000000000000"]) {
      expect(isSafePipelineSegment(ok)).toBe(true);
    }
  });

  it("avviser sti-separatorer, null-byte og tom streng", () => {
    for (const bad of ["", "../evil", "../../etc/passwd", "a/b", "foo\\bar", "with\0null"]) {
      expect(isSafePipelineSegment(bad)).toBe(false);
    }
  });
});

describe("loadPipelineAdminData", () => {
  it("returnerer available=false når katalogen mangler", () => {
    const data = loadPipelineAdminData(path.join(tmpdir(), "finnes-ikke-pipeline-xyz"));
    expect(data.available).toBe(false);
    expect(data.candidates).toEqual([]);
  });

  it("leser innboks, kandidater (med dekning) og ingrediens-utkast fra en temp-katalog", async () => {
    const dir = await makePipelineDir();
    await write("inbox", "ny.json", {
      sourceRecordId: "src-etisk-mat-egne-oppskrifter",
      sourceUrl: "https://www.etiskmat.no/egne-oppskrifter/ny-rett",
      sourceTitle: "Ny rett",
      rawSourceContent: "...",
    });
    await write("candidates", "c1.json", {
      id: "c1",
      status: "evidence_gathered",
      sourceRecordId: "src-etisk-mat-egne-oppskrifter",
      sourceUrl: "https://www.etiskmat.no/egne-oppskrifter/test",
      fingerprint: "url:etiskmat.no/egne-oppskrifter/test",
      recipeId: "recipe-test",
      provenanceRunIds: [],
      discoveredAt: TS,
      statusChangedAt: TS,
    });
    await write("evidence", "c1.json", {
      recipeId: "recipe-test",
      dimension: "health",
      coverage: [
        {
          ingredientId: "ing-mvt-gulrot",
          ingredientName: "Gulrot",
          dimension: "health",
          covered: true,
          evidenceIds: ["ev-1"],
        },
        {
          ingredientId: "ing-vann",
          ingredientName: "Vann",
          dimension: "health",
          covered: false,
          evidenceIds: [],
        },
      ],
      coveredCount: 1,
      gapCount: 1,
    });
    await write("ingredients", "ing-vann.json", {
      id: "ing-vann",
      canonicalName: "Vann",
      slug: "vann",
      category: "annet",
      evidenceIds: [],
      status: "draft",
      isExampleData: false,
      createdAt: TS,
      updatedAt: TS,
    });

    const data = loadPipelineAdminData(dir);
    expect(data.available).toBe(true);
    expect(data.inbox).toHaveLength(1);
    expect(data.inbox[0]?.sourceTitle).toBe("Ny rett");
    expect(data.candidates).toHaveLength(1);
    expect(data.candidates[0]?.coverage).toEqual({ covered: 1, total: 2, gaps: ["Vann"] });
    expect(data.ingredientDrafts.map((d) => d.id)).toContain("ing-vann");
  });

  it("hopper over ugyldige JSON-filer uten å krasje", async () => {
    const dir = await makePipelineDir();
    await writeFile(path.join(dir, "candidates", "bad.json"), "{ikke gyldig", "utf8");
    const data = loadPipelineAdminData(dir);
    expect(data.available).toBe(true);
    expect(data.candidates).toEqual([]);
  });

  it("statusNextAction gir lesbar neste handling", () => {
    expect(statusNextAction("evidence_gathered")).toContain("skåring");
    expect(statusNextAction("ukjent")).toBe("–");
  });
});
