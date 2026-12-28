import { describe, expect, it } from "vitest";
import {
  acquireNutritionSnapshot,
  applySnapshotPieceWeights,
  NewIngredientNutritionSnapshot,
  nutritionCandidates,
  nutritionSnapshotData,
  nutritionSnapshotFoodId,
} from "./dbSnapshot";
import { servingPortionOf } from "./mapFood";
import {
  corpusServingPortions,
  matvaretabellenImport,
  matvaretabellenTestSnapshot,
} from "./snapshot";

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
    // Uten merking er raden samme matvare (rader fra før #683), med uendret sikkerhet.
    expect(snapshot.nutritionMatch).toBe("same_food");
    expect(data.evidence.map((item) => item.confidence)).toEqual(
      corpus.map((item) => item.confidence),
    );
    expect(data.standInFoodName).toBeUndefined();
  });

  it("en stedfortreder gir samme tall med lavere sikkerhet, og ikke sine egne stykkvekter (#683)", () => {
    const row = matvaretabellenTestSnapshot.rows.find((candidate) =>
      ["stk", "dl"].every((unit) =>
        (candidate.portions ?? []).some(
          (p) => p.portionUnit === unit && (unit === "dl" || /^stk\b/i.test(p.portionName)),
        ),
      ),
    )!;
    const base = {
      id: "00000000-0000-4000-8000-000000000002",
      ingredientId: "ing-ny",
      ingredientName: "Ny ingrediens",
      foodId: row.raw.foodId,
      row,
      lookupKey: `mvt:${row.raw.foodId}`,
      rationale: "Nærmeste matvare.",
    };
    const same = nutritionSnapshotData(base);
    const proxy = nutritionSnapshotData({ ...base, nutritionMatch: "proxy" });
    expect(proxy.evidence.map((item) => item.value)).toEqual(same.evidence.map((i) => i.value));
    // 0,85 × 0,6 = 0,51 → taket på 0,4.
    expect(new Set(same.evidence.map((item) => item.confidence))).toEqual(new Set([0.85]));
    expect(new Set(proxy.evidence.map((item) => item.confidence))).toEqual(new Set([0.4]));
    expect(proxy.evidence[0]?.notes).toContain(`Stedfortreder: «${row.raw.foodName}»`);
    expect(proxy.standInFoodName).toBe(row.raw.foodName);
    expect(same.gramPerPiece).toBeGreaterThan(0);
    expect(proxy.gramPerPiece).toBeUndefined();
    expect(proxy.densityGramPerMl).toBe(same.densityGramPerMl);
    // Ingrediensens egen tetthet i FAO/INFOODS («Syrup, maple», 1,32 g/ml) går foran stedfortrederens.
    expect(
      nutritionSnapshotData({ ...base, ingredientName: "Lønnesirup", nutritionMatch: "proxy" })
        .densityGramPerMl,
    ).toBe(1.32);
  });

  it("en stedfortreder gir spiselig andel, men ikke når den er 100 % (#645)", () => {
    const fractionOf = (foodId: string, nutritionMatch: "same_food" | "proxy") => {
      const row = matvaretabellenTestSnapshot.rows.find((r) => r.raw.foodId === foodId)!;
      return nutritionSnapshotData({
        id: "00000000-0000-4000-8000-000000000003",
        ingredientId: "ing-ny",
        ingredientName: "Ny ingrediens",
        foodId,
        row,
        lookupKey: `mvt:${foodId}`,
        rationale: "Test.",
        nutritionMatch,
      }).edibleFraction;
    };
    expect(fractionOf("02.001", "same_food")).toBe(0.88);
    expect(fractionOf("02.001", "proxy")).toBe(0.88);
    expect(fractionOf("01.291", "same_food")).toBe(1);
    expect(fractionOf("01.291", "proxy")).toBeUndefined();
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
    const cookedForm = { dryFraction: 0.32, densityGramPerMl: 0.73 };
    expect(applySnapshotPieceWeights({}, { cookedForm })).toEqual({ cookedForm });
    const unchanged = { gramPerPiece: 1 };
    expect(applySnapshotPieceWeights(unchanged, undefined)).toBe(unchanged);
  });
});

// Tallene er lest i Matvaretabellen: bulgur og pasta 1 porsjon = 75 g, potet 1 porsjon = 170 g og 1 stk.
describe("matvarens eget mål «porsjon» (#900)", () => {
  const rowOf = (foodName: RegExp) =>
    matvaretabellenTestSnapshot.rows.find((row) => foodName.test(row.raw.foodName))!;
  const bulgur = rowOf(/^Bulgur/);
  const snapshot = (fields: object = {}) =>
    nutritionSnapshotData({
      id: "00000000-0000-4000-8000-000000000900",
      ingredientId: "ing-test",
      ingredientName: "Test",
      foodId: bulgur.raw.foodId,
      row: bulgur,
      lookupKey: `mvt:${bulgur.raw.foodId}`,
      rationale: "Test.",
      ...fields,
    });

  it("leses med navnet på matvaren, men viker for vekt per stykk", () => {
    expect(servingPortionOf(bulgur)).toEqual({ grams: 75, foodName: bulgur.raw.foodName });
    expect(servingPortionOf(rowOf(/^Potet, .*rå/))).toBeUndefined();
    expect(servingPortionOf({ ...bulgur, portions: [] })).toBeUndefined();
    expect([...corpusServingPortions.values()]).toContainEqual(servingPortionOf(bulgur));
  });

  it("kommer bare fra raden ingrediensen selv bruker, aldri fra en stedfortreder", () => {
    expect(snapshot({ nutritionMatch: "same_food" }).servingPortion?.grams).toBe(75);
    expect(snapshot({ nutritionMatch: "proxy" }).servingPortion).toBeUndefined();
    for (const usedFor of ["volume_weight", "piece_weight", "slice_weight"]) {
      const lent = snapshot({ nutritionMatch: "proxy", usedFor });
      expect(lent.servingPortion).toBeUndefined();
    }
  });
});

// Tallene er lest i Matvaretabellen: gul løk 1 dl = 55 g, agurk 1 stk = 325 g og 1 skive = 6 g.
describe("en rad som bare låner bort vekten (#723)", () => {
  const lend = (
    foodId: string,
    usedFor: "volume_weight" | "piece_weight" | "slice_weight",
    ingredientName = "Test",
  ) =>
    nutritionSnapshotData({
      id: "00000000-0000-4000-8000-000000000723",
      ingredientId: "ing-test",
      ingredientName,
      foodId,
      row: matvaretabellenTestSnapshot.rows.find((row) => row.raw.foodId === foodId)!,
      lookupKey: `mvt:${foodId}`,
      rationale: "Test.",
      nutritionMatch: "proxy",
      usedFor,
    });

  it("gir bare den vekten den er valgt for, merket som stedfortreder, og aldri næring", () => {
    const volume = lend("06.042", "volume_weight");
    expect(volume).toEqual({
      evidence: [],
      densityGramPerMl: 0.55,
      massSources: [
        expect.objectContaining({
          attribute: "densityGramPerMl",
          value: 0.55,
          standIn: true,
          standInFoodName: "Løk, gul, norsk, rå",
        }),
      ],
    });
    expect(volume.massSources[0]?.evidence.claim).toContain("06.042");
    expect(volume.massSources[0]?.evidence.confidence).toBeLessThan(0.5);
    expect(lend("06.010", "piece_weight")).toEqual({
      evidence: [],
      // Vekten av en skive følger ikke med: et helt stykke er ikke en skive.
      gramPerPiece: 325,
      massSources: [expect.objectContaining({ attribute: "gramPerPiece", standIn: true })],
    });
    // Loff 05.060: 1 skive = 40 g (#922).
    const slice = lend("05.060", "slice_weight");
    expect(slice).toEqual({
      evidence: [],
      gramPerCountedUnit: { skive: 40 },
      massSources: [
        expect.objectContaining({
          attribute: "gramPerCountedUnit.skive",
          value: 40,
          standIn: true,
          standInFoodName: "Loff, fint brød (0-25 %), kjøpt",
        }),
      ],
    });
    expect(slice.massSources[0]?.evidence.confidence).toBeLessThan(0.5);
    expect(lend("06.042", "slice_weight")).toEqual({ evidence: [], massSources: [] });
  });

  it("ingrediensens egen FAO-tetthet går foran", () => {
    // FAO/INFOODS «Syrup, maple»: 1,32 g/ml.
    expect(lend("06.042", "volume_weight", "Lønnesirup")).toMatchObject({
      densityGramPerMl: 1.32,
      massSources: [{ standIn: false }],
    });
  });

  it("er alltid en stedfortreder", () => {
    const row = matvaretabellenTestSnapshot.rows.find((item) => item.raw.foodId === "06.042")!;
    const parsed = NewIngredientNutritionSnapshot.safeParse({
      ingredientId: "ing-test",
      ingredientName: "Test",
      sourceRecordId: "src-matvaretabellen",
      foodId: "06.042",
      foodName: row.raw.foodName,
      row,
      sourceCodes: matvaretabellenTestSnapshot._meta.sourceCodes,
      origin: "agent",
      lookupKey: "mvt:06.042",
      nutritionMatch: "same_food",
      usedFor: "volume_weight",
      rationale: "Test.",
      createdBy: "test",
    });
    expect(parsed.success).toBe(false);
  });
});
