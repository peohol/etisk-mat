import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { Ingredient, Recipe } from "@etisk-mat/domain";
import type { StoredIngredientGapHint } from "@etisk-mat/domain";
import {
  buildSubstitutionContext,
  handleGapFillList,
  handleGapFillStart,
  handleGapFillSubmit,
  handleSubstitutionsStart,
  handleSubstitutionsSubmit,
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
  await writeFile(
    path.join(welfareFixturesDir, "acquired-welfare-sources.json"),
    "[]\n",
    "utf8",
  );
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
    await handleWelfareSourceStart(ING, baseDir, { name: "kalkunfilet", category: "kjøtt" }, IO);
    await writeResponse(ING, {
      suggestion: {
        ingredientId: ING,
        sourceAnimal: "kalkun",
        rationale: "kalkun har ingen velferdsrubrikk ennå",
        confidence: 0.9,
      },
      status: "needs_review",
    });
    const result = await handleWelfareSourceSubmit(ING, baseDir, { ...IO, welfareFixturesDir });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("STOPPET");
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
    expect(result.message).toContain("pnpm agent welfare-source start --ingredient ing-mvt-cheddar");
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

describe("buildSubstitutionContext", () => {
  const recipe = {
    ingredients: [
      { ingredientId: "ing-mvt-smor", displayQuantity: 50, displayUnit: "g", note: "smeltet" },
      { ingredientId: "ing-ukjent-draft", displayQuantity: 2, displayUnit: "stk" },
    ],
    title: "Testrett",
  } as unknown as Recipe;

  const lookups = {
    getIngredient: async (id: string) =>
      id === "ing-mvt-smor" ? { canonicalName: "Smør", category: "meieri" } : undefined,
    listCandidates: async () => [
      { id: "ing-mvt-olivenolje", name: "Olivenolje" },
      { id: "ing-mvt-rapsolje", name: "Rapsolje" },
    ],
  };

  it("bygger kontekst med posisjon, løst navn/kategori, og korpus-kandidater", async () => {
    const ctx = await buildSubstitutionContext(recipe, lookups);
    expect(ctx.recipeTitle).toBe("Testrett");
    expect(ctx.ingredients[0]).toMatchObject({
      position: 0,
      ingredientId: "ing-mvt-smor",
      name: "Smør",
      category: "meieri",
      note: "smeltet",
      displayQuantity: 50,
      displayUnit: "g",
    });
    // Uoppslått ingrediens faller tilbake til slug-utledet navn (ingen kategori).
    const second = ctx.ingredients[1]!;
    expect(second).toMatchObject({
      position: 1,
      ingredientId: "ing-ukjent-draft",
      name: "ukjent draft",
    });
    expect(second.category).toBeUndefined();
    expect(ctx.availableIngredients).toHaveLength(2);
  });
});

describe("substitutions handshake", () => {
  const KEY = "eggerore";
  const CONTEXT = {
    recipeTitle: "Eggerøre",
    ingredients: [
      { position: 0, ingredientId: "ing-mvt-smor", name: "smør", category: "meieri" },
      { position: 1, ingredientId: "ing-mvt-egg", name: "egg", category: "egg" },
    ],
    availableIngredients: [
      { id: "ing-mvt-olivenolje", name: "olivenolje", category: "olje" },
      { id: "ing-mvt-rapsolje", name: "rapsolje", category: "olje" },
    ],
  };

  async function writeContextFile(): Promise<string> {
    const inputPath = path.join(baseDir, "ctx.json");
    await writeFile(inputPath, JSON.stringify(CONTEXT), "utf8");
    return inputPath;
  }

  it("start + submit roundtrip validerer og lagrer forslaget", async () => {
    const inputPath = await writeContextFile();
    const start = await handleSubstitutionsStart(inputPath, KEY, baseDir);
    expect(start.ok).toBe(true);

    const responsePath = path.join(
      baseDir,
      "agent",
      "substitutions",
      KEY,
      "suggest.response.json",
    );
    await writeFile(
      responsePath,
      JSON.stringify({
        suggestions: [
          {
            recipeIngredientPosition: 0,
            alternatives: [{ ingredientId: "ing-mvt-olivenolje" }],
            rationale: "for en plantebasert variant",
            confidence: 0.8,
          },
        ],
        status: "needs_review",
      }),
      "utf8",
    );

    const submit = await handleSubstitutionsSubmit(KEY, baseDir, IO);
    expect(submit.ok).toBe(true);
    expect(submit.message).toContain("FORSLAG VALIDERT");
    const saved = JSON.parse(
      await readFile(
        path.join(baseDir, "agent", "substitutions", KEY, "suggestions.json"),
        "utf8",
      ),
    );
    expect(saved.suggestions).toHaveLength(1);
  });

  it("forslag på samme ingrediens (erstatt X med X) stopper kjøringen", async () => {
    const inputPath = await writeContextFile();
    await handleSubstitutionsStart(inputPath, KEY, baseDir);
    const responsePath = path.join(
      baseDir,
      "agent",
      "substitutions",
      KEY,
      "suggest.response.json",
    );
    await writeFile(
      responsePath,
      JSON.stringify({
        suggestions: [
          {
            recipeIngredientPosition: 0,
            alternatives: [{ ingredientId: "ing-mvt-smor" }],
            rationale: "ugyldig – samme ingrediens",
            confidence: 0.8,
          },
        ],
        status: "needs_review",
      }),
      "utf8",
    );
    const submit = await handleSubstitutionsSubmit(KEY, baseDir, IO);
    expect(submit.ok).toBe(false);
    expect(submit.message).toContain("STOPPET");
  });
});

describe("gap-fill handshake (ADR 0147)", () => {
  const ING = "ing-test-kremflote";
  const now = "2026-07-01T10:00:00.000Z";

  function hint(overrides: Partial<StoredIngredientGapHint> = {}): StoredIngredientGapHint {
    return {
      ingredientId: ING,
      dimension: "nutrition",
      comment: "Varen heter «kremfløte» i Matvaretabellen.",
      status: "submitted",
      createdAt: now,
      updatedAt: now,
      ...overrides,
    } as StoredIngredientGapHint;
  }

  function gapPath(ingredientId: string, dimension: string, file: string): string {
    return path.join(baseDir, "agent", "gap-fill", `${ingredientId}__${dimension}`, file);
  }

  async function writeGapResponse(
    ingredientId: string,
    dimension: string,
    body: unknown,
  ): Promise<void> {
    const p = gapPath(ingredientId, dimension, "select.response.json");
    await mkdir(path.dirname(p), { recursive: true });
    await writeFile(p, JSON.stringify(body), "utf8");
  }

  const IO_GAP = { ...IO, loadGapHints: async () => [hint()] };

  it("list viser innsendte hint og hopper over dismissed", async () => {
    const io = {
      ...IO,
      loadGapHints: async () => [
        hint(),
        hint({ dimension: "price", status: "dismissed", comment: "ikke relevant" }),
      ],
    };
    const result = await handleGapFillList(io);
    expect(result.ok).toBe(true);
    expect(result.message).toContain(`${ING} / nutrition`);
    expect(result.message).toContain("gap-fill start --ingredient");
    expect(result.message).not.toContain("price");
  });

  it("list uten hint melder tom kø", async () => {
    const result = await handleGapFillList({ ...IO, loadGapHints: async () => [] });
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Ingen innsendte");
  });

  it("start skriver kontekst + prompt og merker en ikke-godkjent kilde-lenke", async () => {
    const io = {
      ...IO,
      loadGapHints: async () => [hint({ sourceUrl: "https://example.invalid/kremflote" })],
    };
    const result = await handleGapFillStart(ING, "nutrition", baseDir, io);
    expect(result.ok).toBe(true);
    const context = JSON.parse(await readFile(gapPath(ING, "nutrition", "context.json"), "utf8"));
    expect(context).toMatchObject({
      ingredientId: ING,
      dimension: "nutrition",
      adminSourceUrl: "https://example.invalid/kremflote",
      adminSourceApproved: false,
    });
    const prompt = await readFile(gapPath(ING, "nutrition", "select.prompt.md"), "utf8");
    expect(prompt).toContain("gap-fill-source-selection");
    expect(prompt).toContain(ING);
  });

  it("start merker en godkjent kilde-lenke som godkjent", async () => {
    const io = {
      ...IO,
      loadGapHints: async () => [
        hint({ sourceUrl: "https://www.matvaretabellen.no/naringsinnhold/fløte" }),
      ],
    };
    const result = await handleGapFillStart(ING, "nutrition", baseDir, io);
    expect(result.ok).toBe(true);
    const context = JSON.parse(await readFile(gapPath(ING, "nutrition", "context.json"), "utf8"));
    expect(context.adminSourceApproved).toBe(true);
  });

  it("start uten et innsendt hint stopper med veiledning", async () => {
    const result = await handleGapFillStart(ING, "price", baseDir, IO_GAP);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Fant ingen innsendt hint");
  });

  it("start avviser en ukjent dimensjon", async () => {
    const result = await handleGapFillStart(ING, "taste", baseDir, IO_GAP);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Ukjent dimensjon");
  });

  it("submit skriver et validert forslag og peker på neste deterministiske steg", async () => {
    const io = {
      ...IO,
      loadGapHints: async () => [hint({ sourceUrl: "https://example.invalid/kremflote" })],
    };
    await handleGapFillStart(ING, "nutrition", baseDir, io);
    await writeGapResponse(ING, "nutrition", {
      suggestion: {
        ingredientId: ING,
        dimension: "nutrition",
        lookupKey: "kremfløte",
        rationale: "Admin peker på at varen heter kremfløte.",
        confidence: 0.8,
      },
      status: "needs_review",
    });
    const result = await handleGapFillSubmit(ING, "nutrition", baseDir, io);
    expect(result.ok).toBe(true);
    expect(result.message).toContain("FORSLAG VALIDERT");
    expect(result.message).toContain("kremfløte");
    expect(result.message).toContain("kandidat til kilde-review");
    const suggestion = JSON.parse(await readFile(gapPath(ING, "nutrition", "suggestion.json"), "utf8"));
    expect(suggestion.suggestion.lookupKey).toBe("kremfløte");
  });

  it("submit med «usikker» (lookupKey null) innhenter ingenting", async () => {
    await handleGapFillStart(ING, "nutrition", baseDir, IO_GAP);
    await writeGapResponse(ING, "nutrition", {
      suggestion: {
        ingredientId: ING,
        dimension: "nutrition",
        lookupKey: null,
        rationale: "Hintet gir ingen entydig vare.",
        confidence: 0.3,
      },
      status: "needs_review",
    });
    const result = await handleGapFillSubmit(ING, "nutrition", baseDir, IO_GAP);
    expect(result.ok).toBe(true);
    expect(result.message).toContain("USIKKER");
  });

  it("submit avviser et svar for feil dimensjon (bundet til hullet)", async () => {
    await handleGapFillStart(ING, "nutrition", baseDir, IO_GAP);
    await writeGapResponse(ING, "nutrition", {
      suggestion: {
        ingredientId: ING,
        dimension: "price",
        lookupKey: "kremfløte",
        rationale: "feil dimensjon",
        confidence: 0.8,
      },
      status: "needs_review",
    });
    const result = await handleGapFillSubmit(ING, "nutrition", baseDir, IO_GAP);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("STOPPET");
  });

  it("submit uten klargjort kontekst stopper med veiledning", async () => {
    const result = await handleGapFillSubmit(ING, "nutrition", baseDir, IO_GAP);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Kjør «agent gap-fill start» først");
  });
});
