import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { Ingredient } from "@etisk-mat/domain";
import {
  handleWelfareSourceList,
  handleWelfareSourceStart,
  handleWelfareSourceSubmit,
} from "./agentSuggestCli";

const TS = "2026-06-30T10:00:00.000Z";
const IO = {
  now: () => new Date(TS),
  createId: () => "run-fixed-id",
  modelName: "claude-code-routine-test",
  alreadyMappedWelfare: new Set<string>(),
  nonNorwegianDairy: new Set<string>(),
};

let baseDir: string;
let welfareFixturesDir: string;

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "agent-cli-"));
  welfareFixturesDir = await mkdtemp(path.join(tmpdir(), "agent-fixtures-"));
  await writeFile(path.join(welfareFixturesDir, "acquired-welfare-sources.json"), "[]\n", "utf8");
});

function welfarePath(ingredientId: string, file: string): string {
  return path.join(baseDir, "agent", "welfare-source", ingredientId, file);
}

async function writeResponse(ingredientId: string, body: unknown): Promise<void> {
  await mkdir(path.dirname(welfarePath(ingredientId, "classify.response.json")), {
    recursive: true,
  });
  await writeFile(
    welfarePath(ingredientId, "classify.response.json"),
    JSON.stringify(body),
    "utf8",
  );
}

describe("welfare-source handshake", () => {
  const ING = "ing-test-flote";

  it("start skriver prompt + kontekst fra --name-overstyring", async () => {
    const result = await handleWelfareSourceStart(
      ING,
      baseDir,
      { name: "matfløte", category: "meieri" },
      IO,
    );
    expect(result.ok).toBe(true);
    const prompt = await readFile(welfarePath(ING, "classify.prompt.md"), "utf8");
    expect(prompt).toContain("matfløte");
    expect(prompt).toContain(ING);
    const context = JSON.parse(await readFile(welfarePath(ING, "context.json"), "utf8"));
    expect(context).toMatchObject({ ingredientId: ING, name: "matfløte", category: "meieri" });
  });

  it("start uten navn og ukjent ingrediens stopper med veiledning", async () => {
    const result = await handleWelfareSourceStart("ing-finnes-ikke-xyz", baseDir, {}, IO);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("--name");
  });

  it("submit av entydig kildedyr persisterer til fixturen", async () => {
    await handleWelfareSourceStart(ING, baseDir, { name: "matfløte", category: "meieri" }, IO);
    await writeResponse(ING, {
      suggestion: {
        ingredientId: ING,
        sourceAnimal: "melkeku",
        rationale: "matfløte er et kumelkprodukt",
        confidence: 0.9,
      },
      status: "needs_review",
    });
    const result = await handleWelfareSourceSubmit(ING, baseDir, { ...IO, welfareFixturesDir });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("melkeku");

    const acquired = JSON.parse(
      await readFile(path.join(welfareFixturesDir, "acquired-welfare-sources.json"), "utf8"),
    );
    expect(acquired).toEqual([
      { ingredientId: ING, sourceAnimal: "melkeku", rationale: "matfløte er et kumelkprodukt" },
    ]);
    // Den byggede IngredientWelfareSource bærer provenanceRunId for sporbarhet.
    const source = JSON.parse(await readFile(welfarePath(ING, "welfare-source.json"), "utf8"));
    expect(source.provenanceRunId).toBe("run-fixed-id");
  });

  it("submit av «usikker» (null) persisterer ALDRI – går til admin", async () => {
    await handleWelfareSourceStart(ING, baseDir, { name: "ost", category: "meieri" }, IO);
    await writeResponse(ING, {
      suggestion: {
        ingredientId: ING,
        sourceAnimal: null,
        rationale: "ost uten dyreslag – tvetydig opphav",
        confidence: 0.3,
      },
      status: "needs_review",
    });
    const result = await handleWelfareSourceSubmit(ING, baseDir, { ...IO, welfareFixturesDir });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("USIKKER");

    const acquired = JSON.parse(
      await readFile(path.join(welfareFixturesDir, "acquired-welfare-sources.json"), "utf8"),
    );
    expect(acquired).toEqual([]);
  });

  it("ugyldig dyr (utenfor vokabularet) stopper kjøringen", async () => {
    await handleWelfareSourceStart(ING, baseDir, { name: "strutsefilet", category: "kjøtt" }, IO);
    await writeResponse(ING, {
      suggestion: {
        ingredientId: ING,
        sourceAnimal: "struts",
        rationale: "struts har ingen velferdsrubrikk ennå",
        confidence: 0.9,
      },
      status: "needs_review",
    });
    const result = await handleWelfareSourceSubmit(ING, baseDir, { ...IO, welfareFixturesDir });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("STOPPET");
  });

  it.each([
    ["oksekjøtt", "kjøtt", "melkeku"],
    ["matfløte", "meieri", "storfe"],
  ])("avviser %s (%s) som %s uten å lagre (#760)", async (name, category, sourceAnimal) => {
    await handleWelfareSourceStart(ING, baseDir, { name, category }, IO);
    await writeResponse(ING, {
      suggestion: { ingredientId: ING, sourceAnimal, rationale: "feil dyr", confidence: 0.9 },
      status: "needs_review",
    });
    const result = await handleWelfareSourceSubmit(ING, baseDir, { ...IO, welfareFixturesDir });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("AVVIST");
    expect(
      await readFile(path.join(welfareFixturesDir, "acquired-welfare-sources.json"), "utf8"),
    ).toBe("[]\n");
  });

  it("manglende svar-fil gir veiledning, ikke krasj", async () => {
    await handleWelfareSourceStart(ING, baseDir, { name: "matfløte" }, IO);
    const result = await handleWelfareSourceSubmit(ING, baseDir, { ...IO, welfareFixturesDir });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Svar-filen mangler");
  });

  it("tørrkjøring persisterer ikke", async () => {
    await handleWelfareSourceStart(ING, baseDir, { name: "matfløte", category: "meieri" }, IO);
    await writeResponse(ING, {
      suggestion: {
        ingredientId: ING,
        sourceAnimal: "melkeku",
        rationale: "kumelkprodukt",
        confidence: 0.9,
      },
      status: "needs_review",
    });
    const result = await handleWelfareSourceSubmit(ING, baseDir, {
      ...IO,
      welfareFixturesDir,
      dryRun: true,
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("TØRRKJØRING");
    const acquired = JSON.parse(
      await readFile(path.join(welfareFixturesDir, "acquired-welfare-sources.json"), "utf8"),
    );
    expect(acquired).toEqual([]);
  });
});

describe("welfare-source list", () => {
  function ing(id: string, canonicalName: string, category: string): Ingredient {
    return {
      id,
      canonicalName,
      slug: id.replace(/^ing-(mvt-)?/, ""),
      category: category as Ingredient["category"],
      evidenceIds: [],
      status: "draft",
      isExampleData: false,
      createdAt: TS,
      updatedAt: TS,
    };
  }

  const CORPUS = [
    ing("ing-mvt-cheddar", "Cheddar", "meieri"),
    ing("ing-mvt-melk", "Melk", "meieri"),
    ing("ing-mvt-parmesan", "Parmesan", "meieri"),
    ing("ing-mvt-bcomplement", "Brokkoli", "grønnsak"),
  ];

  it("lister animalske ingredienser uten mapping, ekskluderer mappede + denylist + planteråvarer", async () => {
    const result = await handleWelfareSourceList(baseDir, {
      corpusIngredients: CORPUS,
      alreadyMappedWelfare: new Set(["ing-mvt-melk"]),
      nonNorwegianDairy: new Set(["ing-mvt-parmesan"]),
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("ing-mvt-cheddar");
    expect(result.message).toContain(
      "pnpm agent welfare-source start --ingredient ing-mvt-cheddar",
    );
    expect(result.message).not.toContain("ing-mvt-melk");
    expect(result.message).not.toContain("ing-mvt-parmesan");
    expect(result.message).not.toContain("ing-mvt-bcomplement");
  });

  it("melder «ingen mangler» når alt er mappet/utelatt", async () => {
    const result = await handleWelfareSourceList(baseDir, {
      corpusIngredients: CORPUS,
      alreadyMappedWelfare: new Set(["ing-mvt-cheddar", "ing-mvt-melk"]),
      nonNorwegianDairy: new Set(["ing-mvt-parmesan"]),
    });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Ingen animalske ingredienser mangler");
  });
});
