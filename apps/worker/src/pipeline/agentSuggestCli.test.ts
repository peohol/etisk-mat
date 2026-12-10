import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ingredient, Recipe } from "@etisk-mat/domain";
import type { StoredIngredientGapHint } from "@etisk-mat/domain";
import type { ApiFood } from "@etisk-mat/matvaretabellen";
import {
  buildSubstitutionContext,
  handleGapFillApprove,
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
  // Den gamle «fyll hull»-løypa testes som gjenopprettingsvei; i drift fylles alle fire av agentkøen.
  agentQueueDimensions: [] as string[],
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

    const responsePath = path.join(baseDir, "agent", "substitutions", KEY, "suggest.response.json");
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
      await readFile(path.join(baseDir, "agent", "substitutions", KEY, "suggestions.json"), "utf8"),
    );
    expect(saved.suggestions).toHaveLength(1);
  });

  it("forslag på samme ingrediens (erstatt X med X) stopper kjøringen", async () => {
    const inputPath = await writeContextFile();
    await handleSubstitutionsStart(inputPath, KEY, baseDir);
    const responsePath = path.join(baseDir, "agent", "substitutions", KEY, "suggest.response.json");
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

  /** Minimal gyldig ApiFood – konstituenter trengs ikke i dry-run (ingen rad bygges). */
  function food(foodId: string, foodGroupId: string, foodName: string): ApiFood {
    return {
      foodId,
      foodGroupId,
      foodName,
      energy: { sourceId: "S1", quantity: 100, unit: "kJ" },
      calories: { sourceId: "S1", quantity: 24, unit: "kcal" },
      constituents: [],
    };
  }
  // Fake Matvaretabellen-katalog: kremfløte (entydig meieri) for det deterministiske ernærings-oppslaget.
  const FOODS: ApiFood[] = [food("99.020", "01.1", "Kremfløte, rå")];

  // Injiserbare fixtures-kataloger så den deterministiske innhentingen i submit kjører uten nett/disk-lek.
  let nutFixturesDir: string;
  let impFixturesDir: string;
  let priceFixturesDir: string;

  beforeEach(async () => {
    nutFixturesDir = await mkdtemp(path.join(tmpdir(), "gap-nut-"));
    await writeFile(path.join(nutFixturesDir, "acquired-selection.json"), "[]\n");
    impFixturesDir = await mkdtemp(path.join(tmpdir(), "gap-imp-"));
    await writeFile(path.join(impFixturesDir, "acquired-environment-selection.json"), "[]\n");
    priceFixturesDir = await mkdtemp(path.join(tmpdir(), "gap-price-"));
    await writeFile(path.join(priceFixturesDir, "kassalapp-price-selection.json"), "[]\n");
  });

  /** IO for den deterministiske innhentingen: injiserer katalog + fixtures så submit kjører offline. */
  function acqIo(extra: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      agentQueueDimensions: [],
      foods: FOODS,
      nutritionFixturesDir: nutFixturesDir,
      impactFixturesDir: impFixturesDir,
      priceFixturesDir: priceFixturesDir,
      ...extra,
    };
  }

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

  it("i drift behandles hint for de fire dimensjonene ikke her: agentkøen fyller, hintet blir stående", async () => {
    const closed: string[] = [];
    const drift = {
      ...IO,
      agentQueueDimensions: undefined,
      loadGapHints: async () => [hint(), hint({ dimension: "environment" })],
      closeGapHint: async (id: string, dim: string) => {
        closed.push(`${id}/${dim}`);
      },
    };
    const list = await handleGapFillList(drift);
    expect(list.ok).toBe(true);
    expect(list.message).toContain("Ingen innsendte");
    expect(list.message).toContain("agentkøen");
    const start = await handleGapFillStart(ING, "nutrition", baseDir, drift);
    expect(start.ok).toBe(false);
    expect(start.message).toContain("Hintet er urørt");
    const submit = await handleGapFillSubmit(ING, "environment", baseDir, drift);
    expect(submit.ok).toBe(false);
    expect(closed).toEqual([]);
  });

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

  it("start slår opp navnet på en live ingrediens (UUID) via resolveLiveIngredientName", async () => {
    const uuid = "e13bf2bf-0389-59dd-9087-9a8fa7669b6f";
    const io = {
      ...IO,
      loadGapHints: async () => [hint({ ingredientId: uuid, dimension: "nutrition" })],
      resolveLiveIngredientName: async (id: string) => (id === uuid ? "Bulgurgryn" : undefined),
    };
    const result = await handleGapFillStart(uuid, "nutrition", baseDir, io);
    expect(result.ok).toBe(true);
    const context = JSON.parse(await readFile(gapPath(uuid, "nutrition", "context.json"), "utf8"));
    expect(context.ingredientName).toBe("Bulgurgryn");
  });

  it("start faller tilbake på id-utledet navn når live-oppslaget ikke finner ingrediensen", async () => {
    const uuid = "e13bf2bf-0389-59dd-9087-9a8fa7669b6f";
    const io = {
      ...IO,
      loadGapHints: async () => [hint({ ingredientId: uuid, dimension: "nutrition" })],
      resolveLiveIngredientName: async () => undefined,
    };
    const result = await handleGapFillStart(uuid, "nutrition", baseDir, io);
    expect(result.ok).toBe(true);
    const context = JSON.parse(await readFile(gapPath(uuid, "nutrition", "context.json"), "utf8"));
    // Uten treff brukes det id-utledede navnet – men start kaster ALDRI.
    expect(context.ingredientName).toBe("e13bf2bf 0389 59dd 9087 9a8fa7669b6f");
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

  it("submit henter en deterministisk næringskandidat og peker på admin-review", async () => {
    const io = acqIo({
      ...IO,
      loadGapHints: async () => [hint({ sourceUrl: "https://example.invalid/kremflote" })],
    });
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
    expect(result.message).toContain("Deterministisk kandidat");
    expect(result.message).toContain("Matvaretabellen-treff");
    expect(result.message).toContain("kandidat til kilde-review");
    const suggestion = JSON.parse(
      await readFile(gapPath(ING, "nutrition", "suggestion.json"), "utf8"),
    );
    expect(suggestion.suggestion.lookupKey).toBe("kremfløte");
    // Den deterministiske kandidaten er et kilde-MATCH (tallet materialiseres først ved godkjenning).
    expect(suggestion.acquisition).toMatchObject({
      dimension: "nutrition",
      source: "matvaretabellen",
      status: "acquired",
      lookupKey: "kremfløte",
    });
    expect(suggestion.acquisition.match.foodId).toBe("99.020");
  });

  it("submit bevarer forslaget når den deterministiske innhentingen kaster (status error)", async () => {
    // Ingen injisert katalog + en fixtures-dir uten acquired-selection.json → runNutritionAcquire kaster.
    const io = {
      ...IO,
      loadGapHints: async () => [hint()],
      nutritionFixturesDir: await mkdtemp(path.join(tmpdir(), "gap-nut-empty-")),
      foods: FOODS,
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
    // Forslaget bevares (ok) og skrives til tross for innhentings-feilen – ikke en hard-feil.
    expect(result.ok).toBe(true);
    const suggestion = JSON.parse(
      await readFile(gapPath(ING, "nutrition", "suggestion.json"), "utf8"),
    );
    expect(suggestion.suggestion.lookupKey).toBe("kremfløte");
    expect(suggestion.acquisition.status).toBe("error");
  });

  it("submit (miljø) henter en deterministisk P&N-mapping som kilde-match", async () => {
    const io = acqIo({
      ...IO,
      loadGapHints: async () => [hint({ dimension: "environment", comment: "P&N: potet" })],
    });
    await handleGapFillStart(ING, "environment", baseDir, io);
    await writeGapResponse(ING, "environment", {
      suggestion: {
        ingredientId: ING,
        dimension: "environment",
        lookupKey: "potet",
        rationale: "Nærmeste P&N-produkt er poteter.",
        confidence: 0.7,
      },
      status: "needs_review",
    });
    const result = await handleGapFillSubmit(ING, "environment", baseDir, io);
    expect(result.ok).toBe(true);
    expect(result.message).toContain("P&N-produkt");
    const suggestion = JSON.parse(
      await readFile(gapPath(ING, "environment", "suggestion.json"), "utf8"),
    );
    expect(suggestion.acquisition).toMatchObject({
      dimension: "environment",
      source: "poore-nemecek",
      status: "acquired",
      product: "Potatoes",
    });
  });

  it("submit (pris) henter et deterministisk kr/kg-tall via injisert Kassalapp-fetch", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              name: "Kremfløte 1kg",
              current_price: 40,
              weight: 1,
              weight_unit: "kg",
              store: { name: "KIWI" },
            },
          ],
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;
    const io = acqIo({
      ...IO,
      loadGapHints: async () => [hint({ dimension: "price", comment: "søk «kremfløte»" })],
      kassalappToken: "test-token",
      kassalappFetch: fetchImpl,
    });
    await handleGapFillStart(ING, "price", baseDir, io);
    await writeGapResponse(ING, "price", {
      suggestion: {
        ingredientId: ING,
        dimension: "price",
        lookupKey: "kremfløte",
        rationale: "Søkenavn i Kassalapp.",
        confidence: 0.6,
      },
      status: "needs_review",
    });
    const result = await handleGapFillSubmit(ING, "price", baseDir, io);
    expect(result.ok).toBe(true);
    expect(result.message).toContain("Kandidatpris: 40 kr/kg");
    const suggestion = JSON.parse(await readFile(gapPath(ING, "price", "suggestion.json"), "utf8"));
    expect(suggestion.acquisition).toMatchObject({
      dimension: "price",
      source: "kassalapp",
      status: "acquired",
      nokPerKg: 40,
    });
  });

  it("submit (pris) bygger «typisk spenn» fra ALLE sammenlignbare hverdagsvarer (ADR 0080)", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              name: "Bulgur 500g Jasmin",
              current_price: 15,
              weight: 500,
              weight_unit: "g",
              store: { name: "KIWI" },
            },
            {
              name: "Hasat Bulgur 1kg",
              current_price: 21.9,
              weight: 1,
              weight_unit: "kg",
              store: { name: "Coop" },
            },
            {
              name: "Sunrise Bulgur Grov 1kg",
              current_price: 28,
              weight: 1,
              weight_unit: "kg",
              store: { name: "MENY" },
            },
            {
              name: "Hasat Bulgur Fin 1kg",
              current_price: 25,
              weight: 1,
              weight_unit: "kg",
              store: { name: "Coop" },
            },
          ],
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;
    const io = acqIo({
      ...IO,
      loadGapHints: async () => [hint({ dimension: "price", comment: "flere bulgur-priser" })],
      kassalappToken: "test-token",
      kassalappFetch: fetchImpl,
    });
    await handleGapFillStart(ING, "price", baseDir, io);
    await writeGapResponse(ING, "price", {
      suggestion: {
        ingredientId: ING,
        dimension: "price",
        lookupKey: "bulgur",
        rationale: "Søkenavn i Kassalapp.",
        confidence: 0.9,
      },
      status: "needs_review",
    });
    const result = await handleGapFillSubmit(ING, "price", baseDir, io);
    expect(result.ok).toBe(true);
    expect(result.message).toContain("typisk 21.9–30 kr/kg fra 4 varer");
    const suggestion = JSON.parse(await readFile(gapPath(ING, "price", "suggestion.json"), "utf8"));
    expect(suggestion.acquisition).toMatchObject({
      dimension: "price",
      source: "kassalapp",
      status: "acquired",
      nokPerKg: 21.9,
      nokPerKgLow: 21.9,
      nokPerKgHigh: 30,
      bandSampleSize: 4,
    });
  });

  it("submit (pris) sender masse-fakta så volumvarer (ml/l) regnes om til kr/kg", async () => {
    // Draft-ingrediens med tetthet: uten den ville et literpris-produkt falt til no_match (Codex P2).
    const MELK = "ing-test-melk";
    const draftDir = path.join(baseDir, "ingredients");
    await mkdir(draftDir, { recursive: true });
    await writeFile(
      path.join(draftDir, `${MELK}.json`),
      JSON.stringify({
        id: MELK,
        canonicalName: "Melk",
        slug: "melk",
        category: "meieri",
        densityGramPerMl: 1.03,
        evidenceIds: [],
        status: "needs_review",
        isExampleData: false,
        createdAt: now,
        updatedAt: now,
      }),
      "utf8",
    );
    // Kassalapp-produkt solgt per liter – konverterbart KUN med tetthet.
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              name: "Lettmelk 1L",
              current_price: 20.6,
              weight: 1,
              weight_unit: "l",
              store: { name: "KIWI" },
            },
          ],
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;
    const io = acqIo({
      ...IO,
      loadGapHints: async () => [
        hint({ ingredientId: MELK, dimension: "price", comment: "søk «melk»" }),
      ],
      kassalappToken: "test-token",
      kassalappFetch: fetchImpl,
    });
    await handleGapFillStart(MELK, "price", baseDir, io);
    await writeGapResponse(MELK, "price", {
      suggestion: {
        ingredientId: MELK,
        dimension: "price",
        lookupKey: "melk",
        rationale: "Søkenavn i Kassalapp.",
        confidence: 0.6,
      },
      status: "needs_review",
    });
    const result = await handleGapFillSubmit(MELK, "price", baseDir, io);
    expect(result.ok).toBe(true);
    const suggestion = JSON.parse(
      await readFile(gapPath(MELK, "price", "suggestion.json"), "utf8"),
    );
    // Tetthet lot literprisen bli konvertert (ellers no_match): 20.6 kr/l ÷ 1.03 kg/l = 20 kr/kg.
    expect(suggestion.acquisition.status).toBe("acquired");
    expect(suggestion.acquisition.nokPerKg).toBe(20);
  });

  it("submit (pris) uten nøkkel degraderer pent (no_token, ingen nettverk) og blokkerer ikke", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    // Sørg for at det ikke finnes noen nøkkel (verken injisert eller i miljøet) i denne testen.
    const savedToken = process.env.KASSALAPP_API_TOKEN;
    delete process.env.KASSALAPP_API_TOKEN;
    try {
      const io = acqIo({
        ...IO,
        loadGapHints: async () => [hint({ dimension: "price" })],
        kassalappFetch: fetchImpl,
      });
      await handleGapFillStart(ING, "price", baseDir, io);
      await writeGapResponse(ING, "price", {
        suggestion: {
          ingredientId: ING,
          dimension: "price",
          lookupKey: "kremfløte",
          rationale: "Søkenavn i Kassalapp.",
          confidence: 0.6,
        },
        status: "needs_review",
      });
      const result = await handleGapFillSubmit(ING, "price", baseDir, io);
      expect(result.ok).toBe(true);
      expect(fetchImpl as unknown as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
      const suggestion = JSON.parse(
        await readFile(gapPath(ING, "price", "suggestion.json"), "utf8"),
      );
      expect(suggestion.acquisition.status).toBe("no_token");
    } finally {
      if (savedToken !== undefined) process.env.KASSALAPP_API_TOKEN = savedToken;
    }
  });

  it("submit (velferd) peker til det eksisterende kildedyr-sporet, ingen egen innhenting", async () => {
    const io = acqIo({
      ...IO,
      loadGapHints: async () => [hint({ dimension: "welfare", comment: "kildedyr = melkeku" })],
    });
    await handleGapFillStart(ING, "welfare", baseDir, io);
    await writeGapResponse(ING, "welfare", {
      suggestion: {
        ingredientId: ING,
        dimension: "welfare",
        lookupKey: "melkeku",
        rationale: "Fløte kommer fra melkeku.",
        confidence: 0.8,
      },
      status: "needs_review",
    });
    const result = await handleGapFillSubmit(ING, "welfare", baseDir, io);
    expect(result.ok).toBe(true);
    expect(result.message).toContain("welfare-source");
    const suggestion = JSON.parse(
      await readFile(gapPath(ING, "welfare", "suggestion.json"), "utf8"),
    );
    expect(suggestion.acquisition).toMatchObject({
      dimension: "welfare",
      deferredTo: "welfare-source",
      lookupKey: "melkeku",
    });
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

  // ---- approve (slice 4): materialisér deterministisk + lukk hint ----

  function priceResponse(price: number) {
    return new Response(
      JSON.stringify({
        data: [
          {
            name: "Kremfløte 1kg",
            current_price: price,
            weight: 1,
            weight_unit: "kg",
            store: { name: "KIWI" },
          },
        ],
      }),
      { status: 200 },
    );
  }

  /** Kjør start + submit for et prishull (skriver forslags-artefaktet approve trenger). */
  async function submitPriceSuggestion(
    io: Record<string, unknown>,
    lookupKey = "kremfløte",
  ): Promise<void> {
    await handleGapFillStart(ING, "price", baseDir, io);
    await writeGapResponse(ING, "price", {
      suggestion: {
        ingredientId: ING,
        dimension: "price",
        lookupKey,
        rationale: "Søk.",
        confidence: 0.6,
      },
      status: "needs_review",
    });
    await handleGapFillSubmit(ING, "price", baseDir, io);
  }

  it("approve (pris) materialiserer den kildebelagte raden og lukker hintet", async () => {
    // Fersk Response per kall (body-strømmen kan bare leses én gang; submit + approve kaller begge).
    const fetchImpl = vi
      .fn()
      .mockImplementation(async () => priceResponse(40)) as unknown as typeof fetch;
    const closed: Array<[string, string]> = [];
    const io = acqIo({
      ...IO,
      loadGapHints: async () => [hint({ dimension: "price" })],
      kassalappToken: "test-token",
      kassalappFetch: fetchImpl,
      closeGapHint: async (i: string, d: string) => {
        closed.push([i, d]);
      },
    });
    await submitPriceSuggestion(io);
    const result = await handleGapFillApprove(ING, "price", baseDir, io);
    expect(result.ok).toBe(true);
    expect(result.message).toContain("GODKJENT");
    expect(result.message).toContain("Hintet er lukket");
    // Raden er faktisk skrevet til pris-fixturen (materialisert, ikke dry-run).
    const rows = JSON.parse(
      await readFile(path.join(priceFixturesDir, "kassalapp-price-selection.json"), "utf8"),
    ) as Array<{ ingredientId: string; nokPerKg: number }>;
    expect(rows.find((r) => r.ingredientId === ING)?.nokPerKg).toBe(40);
    // Hintet ble lukket med riktig (ingrediens, dimensjon).
    expect(closed).toEqual([[ING, "price"]]);
    // Sporbart godkjennings-artefakt skrevet.
    const approval = JSON.parse(await readFile(gapPath(ING, "price", "approval.json"), "utf8"));
    expect(approval).toMatchObject({
      ingredientId: ING,
      dimension: "price",
      lookupKey: "kremfløte",
    });
  });

  it("approve lukker ALDRI hintet når materialiseringen feiler (no_match)", async () => {
    const fetchImpl = vi
      .fn()
      .mockImplementation(
        async () => new Response(JSON.stringify({ data: [] }), { status: 200 }),
      ) as unknown as typeof fetch;
    const closed: Array<[string, string]> = [];
    const io = acqIo({
      ...IO,
      loadGapHints: async () => [hint({ dimension: "price" })],
      kassalappToken: "test-token",
      kassalappFetch: fetchImpl,
      closeGapHint: async (i: string, d: string) => {
        closed.push([i, d]);
      },
    });
    await submitPriceSuggestion(io);
    const result = await handleGapFillApprove(ING, "price", baseDir, io);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("IKKE MATERIALISERT");
    expect(closed).toEqual([]); // hintet står
  });

  it("approve (velferd) ruter til kildedyr-sporet og lukker ikke hintet", async () => {
    const closed: Array<[string, string]> = [];
    const io = acqIo({
      ...IO,
      loadGapHints: async () => [hint({ dimension: "welfare", comment: "kildedyr = melkeku" })],
      closeGapHint: async (i: string, d: string) => {
        closed.push([i, d]);
      },
    });
    await handleGapFillStart(ING, "welfare", baseDir, io);
    await writeGapResponse(ING, "welfare", {
      suggestion: {
        ingredientId: ING,
        dimension: "welfare",
        lookupKey: "melkeku",
        rationale: "x",
        confidence: 0.8,
      },
      status: "needs_review",
    });
    await handleGapFillSubmit(ING, "welfare", baseDir, io);
    const result = await handleGapFillApprove(ING, "welfare", baseDir, io);
    expect(result.ok).toBe(true);
    expect(result.message).toContain("welfare-source");
    expect(closed).toEqual([]);
  });

  it("approve (næring) lukker ALDRI hintet når oppslaget treffer en annen korpus-ingrediens", async () => {
    // Nærings-innhentingen avleder id fra matvaren: «kremfløte» → ing-mvt-kremflote, IKKE hullets
    // ing-test-kremflote. Da må approve nekte å materialisere/lukke (hullet står, ingen urelatert skriving).
    const closed: Array<[string, string]> = [];
    const io = acqIo({
      ...IO,
      loadGapHints: async () => [hint()],
      closeGapHint: async (i: string, d: string) => {
        closed.push([i, d]);
      },
    });
    await handleGapFillStart(ING, "nutrition", baseDir, io);
    await writeGapResponse(ING, "nutrition", {
      suggestion: {
        ingredientId: ING,
        dimension: "nutrition",
        lookupKey: "kremfløte",
        rationale: "x",
        confidence: 0.8,
      },
      status: "needs_review",
    });
    await handleGapFillSubmit(ING, "nutrition", baseDir, io);
    const result = await handleGapFillApprove(ING, "nutrition", baseDir, io);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("IKKE MATERIALISERT");
    expect(result.message).toContain("ing-mvt-kremflote");
    expect(closed).toEqual([]); // hintet står
  });

  it("approve uten et submitert forslag stopper med veiledning", async () => {
    const result = await handleGapFillApprove(ING, "price", baseDir, IO_GAP);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("Kjør «agent gap-fill start» + «… submit» først");
  });

  it("approve avviser et «usikkert» forslag (lookupKey null)", async () => {
    await handleGapFillStart(ING, "nutrition", baseDir, IO_GAP);
    // Skriv et artefakt med lookupKey null direkte (submit ville normalt ikke skrevet noe da).
    await writeFile(
      gapPath(ING, "nutrition", "suggestion.json"),
      JSON.stringify({
        suggestion: {
          ingredientId: ING,
          dimension: "nutrition",
          lookupKey: null,
          rationale: "x",
          confidence: 0.3,
        },
        status: "needs_review",
      }),
      "utf8",
    );
    const result = await handleGapFillApprove(ING, "nutrition", baseDir, IO_GAP);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("usikkert");
  });
});
