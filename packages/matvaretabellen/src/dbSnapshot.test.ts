import { describe, expect, it } from "vitest";
import {
  acquireNutritionSnapshot,
  applySnapshotPieceWeights,
  NewIngredientNutritionSnapshot,
  nutritionCandidates,
  nutritionSnapshotData,
  nutritionSnapshotFoodId,
} from "./dbSnapshot";
import { matvaretabellenImport, matvaretabellenTestSnapshot } from "./snapshot";

const sample = matvaretabellenTestSnapshot.rows[0]!;
const apiFood = { ...sample.raw, ...(sample.portions ? { portions: sample.portions } : {}) };
const sources = Object.entries(matvaretabellenTestSnapshot._meta.sourceCodes).map(
  ([sourceId, description]) => ({ sourceId, description }),
);

function fakeFetch(status = 200): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input);
    const body = url.includes("sources") ? { sources } : { foods: [apiFood] };
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
}

describe("versjonerte Matvaretabellen-snapshots i databasen (ADR 0185)", () => {
  it("leser matvarekoden fra oppslagsnøkkelen", () => {
    expect(nutritionSnapshotFoodId("mvt:01.329")).toBe("01.329");
    expect(nutritionSnapshotFoodId(" MVT:05.003 ")).toBe("05.003");
    expect(nutritionSnapshotFoodId("ing-mvt-melk")).toBeNull();
    expect(nutritionSnapshotFoodId("mvt:../x")).toBeNull();
  });

  it("henter én matvare og bygger validert rådata med kildekoder", async () => {
    const result = await acquireNutritionSnapshot(sample.raw.foodId, {
      fetchImpl: fakeFetch(),
      retrievedAt: "2026-12-10T05:00:00.000Z",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.row.snapshotHash).toBe(sample.snapshotHash);
    expect(Object.keys(result.sourceCodes).length).toBeGreaterThan(0);
    expect((await acquireNutritionSnapshot("99.999", { fetchImpl: fakeFetch() })).ok).toBe(false);
    expect(await acquireNutritionSnapshot("01.001", { fetchImpl: fakeFetch(503) })).toMatchObject({
      ok: false,
      code: "unavailable",
    });
  });

  it("gir de samme næringstallene som korpuset, men egne id-er for ingrediensen", async () => {
    const acquired = await acquireNutritionSnapshot(sample.raw.foodId, {
      fetchImpl: fakeFetch(),
      retrievedAt: sample.retrievedAt,
    });
    if (!acquired.ok) throw new Error("forventet treff");
    const snapshot = NewIngredientNutritionSnapshot.parse({
      ingredientId: "ing-ny",
      ingredientName: "Ny ingrediens",
      sourceRecordId: "src-matvaretabellen",
      foodId: sample.raw.foodId,
      foodName: acquired.foodName,
      row: acquired.row,
      sourceCodes: acquired.sourceCodes,
      origin: "agent",
      lookupKey: `mvt:${sample.raw.foodId}`,
      rationale: "Samme matvare.",
      createdBy: "arbeid",
    });
    const data = nutritionSnapshotData({ ...snapshot, id: "3f2a9c1e-0000-4000-8000-000000000000" });
    const corpus = matvaretabellenImport.evidence.filter(
      (item) => item.dimension === "health" && item.claim.includes(`matvare ${sample.raw.foodId})`),
    );
    expect(data.evidence.map((item) => item.value)).toEqual(corpus.map((item) => item.value));
    expect(data.evidence.every((item) => item.subjectId === "ing-ny")).toBe(true);
    const corpusIds = new Set(matvaretabellenImport.evidence.map((item) => item.id));
    expect(data.evidence.some((item) => corpusIds.has(item.id))).toBe(false);
  });

  it("avviser rådata uten beskrevne kildekoder", () => {
    expect(
      NewIngredientNutritionSnapshot.safeParse({
        ingredientId: "ing-ny",
        ingredientName: "Ny",
        sourceRecordId: "src-matvaretabellen",
        foodId: sample.raw.foodId,
        foodName: sample.raw.foodName,
        row: sample,
        sourceCodes: {},
        origin: "agent",
        lookupKey: "mvt:x",
        rationale: "r",
        createdBy: "arbeid",
      }).success,
    ).toBe(false);
  });

  it("rangerer kandidater fra katalogen", async () => {
    const result = await nutritionCandidates(sample.raw.foodName, { fetchImpl: fakeFetch() });
    expect(result).toMatchObject({ ok: true, candidates: [{ foodId: sample.raw.foodId }] });
  });

  it("viser hovedtallene for kandidatene, og «ikke oppgitt» i stedet for 0", async () => {
    // Tallene er skrevet av fra Matvaretabellens katalog for «Tofu» (06.704).
    const tofu = matvaretabellenTestSnapshot.rows.find((row) => row.raw.foodId === "06.704")!.raw;
    const withoutFiber = {
      ...tofu,
      constituents: tofu.constituents.filter((item) => item.nutrientId !== "Fiber"),
    };
    const fetchImpl = (async () =>
      new Response(JSON.stringify({ foods: [withoutFiber] }))) as unknown as typeof fetch;
    const result = await nutritionCandidates("tofu", { fetchImpl });
    expect(result).toMatchObject({
      candidates: [{ nutrientsPer100g: { kcal: 133, g_fat: 8.5, g_fiber: null } }],
    });
  });
});

describe("standardvekt fra lagrede rader (ADR 0190 pkt. 5, #582)", () => {
  it("tar med vekt per stykk når matvaren har et stk-porsjonsmål", () => {
    const withPiece = matvaretabellenTestSnapshot.rows.find((row) =>
      (row.portions ?? []).some(
        (p) => p.portionUnit === "stk" && /^stk\b/i.test(p.portionName) && p.unit === "g",
      ),
    );
    expect(withPiece).toBeDefined();
    const data = nutritionSnapshotData({
      id: "00000000-0000-4000-8000-000000000001",
      ingredientId: "ing-ny",
      ingredientName: "Ny ingrediens",
      foodId: withPiece!.raw.foodId,
      row: withPiece!,
      lookupKey: `mvt:${withPiece!.raw.foodId}`,
      rationale: "Test av standardvekt fra porsjonsmål.",
    });
    expect(data.gramPerPiece).toBeGreaterThan(0);
  });

  it("fyller bare inn vekt ingrediensen mangler, og overskriver aldri", () => {
    expect(applySnapshotPieceWeights({}, { gramPerPiece: 15 })).toEqual({ gramPerPiece: 15 });
    expect(applySnapshotPieceWeights({ gramPerPiece: 20 }, { gramPerPiece: 15 })).toEqual({
      gramPerPiece: 20,
    });
    expect(
      applySnapshotPieceWeights(
        { gramPerCountedUnit: { fedd: 3 } },
        { gramPerCountedUnit: { fedd: 5, skive: 2 } },
      ),
    ).toEqual({ gramPerCountedUnit: { fedd: 3, skive: 2 } });
    const unchanged = { gramPerPiece: 1 };
    expect(applySnapshotPieceWeights(unchanged, undefined)).toBe(unchanged);
  });
});
