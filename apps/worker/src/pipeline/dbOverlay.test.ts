import { describe, expect, it } from "vitest";
import { gapDimensionKey, type EvidenceItem, type Ingredient } from "@etisk-mat/domain";
import {
  INGREDIENT_DATA_BORROWS,
  matvaretabellenTestSnapshot,
  type IngredientNutritionSnapshot,
} from "@etisk-mat/matvaretabellen";
import {
  buildPipelineDbOverlay,
  hasSupabaseEnv,
  withDbOverlay,
  type PipelineDbData,
} from "./dbOverlay";
import { kassalappPriceSelection } from "@etisk-mat/public-data";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { recipeBorrowedNutrition, type PipelineStores } from "./steps";

const TS = "2026-12-10T07:00:00.000Z";
const sample = matvaretabellenTestSnapshot.rows[0]!;

function evidence(
  id: string,
  subjectId: string,
  dimension: EvidenceItem["dimension"],
  value: number,
  extra: Partial<EvidenceItem> = {},
): EvidenceItem {
  return {
    id,
    subjectType: "ingredient",
    subjectId,
    claim: `${dimension}=${value}`,
    dimension,
    value,
    valueUnit: dimension === "environment" ? "kg_co2e" : "nok",
    valueBasis: "per_kg",
    source: { sourceRecordId: "src-test", title: "Test", retrievedAt: TS, isExampleData: false },
    confidence: 0.8,
    retrievedAt: TS,
    ...extra,
  } as EvidenceItem;
}

function snapshot(ingredientId: string): IngredientNutritionSnapshot {
  return {
    id: "3f2a9c1e-0000-4000-8000-000000000000",
    createdAt: TS,
    ingredientId,
    ingredientName: "Mozzarella",
    sourceRecordId: "src-matvaretabellen",
    foodId: sample.raw.foodId,
    foodName: sample.raw.foodName,
    row: sample,
    sourceCodes: matvaretabellenTestSnapshot._meta.sourceCodes,
    origin: "agent",
    lookupKey: `mvt:${sample.raw.foodId}`,
    rationale: "Samme matvare.",
    usedFor: "nutrition",
    createdBy: "arbeid",
  } as IngredientNutritionSnapshot;
}

const EMPTY: PipelineDbData = {
  welfareSources: [],
  dataBorrows: [],
  adminEvidence: [],
  nutritionSnapshots: [],
  priceSnapshots: [],
  displayOverrides: [],
  deletedIngredients: [],
  notApplicableGaps: [],
};

/** Overlegget uten kjente utkast; id-oversettelsen har egne tester under. */
const overlayFrom = (data: PipelineDbData, fileIds: string[] = []) =>
  buildPipelineDbOverlay(data, fileIds);

function fileStores(files: {
  ingredient?: Ingredient;
  nutrition?: EvidenceItem[];
  environment?: EvidenceItem[];
}): PipelineStores {
  const pick = (items: EvidenceItem[] | undefined, id: string) =>
    Promise.resolve((items ?? []).filter((e) => e.subjectId === id));
  return {
    candidates: { save: () => Promise.resolve() },
    rejected: { existsByFingerprint: () => Promise.resolve(false), save: () => Promise.resolve() },
    corpus: {
      hasFingerprint: () => Promise.resolve(false),
      findComparableRecipes: () => Promise.resolve([]),
    },
    ingredients: {
      listCanonical: () => Promise.resolve([]),
      saveDraft: () => Promise.resolve(),
      getById: (id) => Promise.resolve(id === files.ingredient?.id ? files.ingredient : undefined),
    },
    evidence: {
      nutritionFor: (id) => pick(files.nutrition, id),
      environmentFor: (id) => pick(files.environment, id),
      welfareFor: () => Promise.resolve([]),
    },
  };
}

describe("databasens fyllinger i pipelinen (ADR 0177)", () => {
  it("uten overlegg er storene uendret", () => {
    const stores = fileStores({});
    expect(withDbOverlay(stores, undefined)).toBe(stores);
  });

  it("klimabevis fra databasen erstatter filbevis for samme ingrediens; pris fra databasen ignoreres", async () => {
    const overlay = overlayFrom({
      ...EMPTY,
      adminEvidence: [
        evidence("db-env", "ing-mozzarella", "environment", 9.5),
        evidence("db-price", "ing-mozzarella", "price", 120),
      ],
    });
    const stores = withDbOverlay(
      fileStores({
        environment: [
          evidence("file-env", "ing-mozzarella", "environment", 7),
          evidence("file-env-annen", "ing-tomat", "environment", 1.4),
        ],
      }),
      overlay,
    );
    expect((await stores.evidence.environmentFor("ing-mozzarella")).map((e) => e.id)).toEqual([
      "db-env",
    ]);
    expect((await stores.evidence.environmentFor("ing-tomat")).map((e) => e.id)).toEqual([
      "file-env-annen",
    ]);
  });

  it("beholder avskogingsrisikoen fra filene når databasen fyller klima (smør, #764)", async () => {
    const overlay = overlayFrom({
      ...EMPTY,
      adminEvidence: [evidence("db-klima", "ing-mvt-smor", "environment", 7.88)],
    });
    const stores = withDbOverlay(
      fileStores({
        environment: [
          evidence("fil-klima", "ing-mvt-smor", "environment", 9),
          evidence("fil-avskoging", "ing-mvt-smor", "environment", 55, {
            valueUnit: "biodiversity_risk",
            valueBasis: "absolute",
          }),
        ],
      }),
      overlay,
    );
    expect((await stores.evidence.environmentFor("ing-mvt-smor")).map((e) => e.id)).toEqual([
      "fil-avskoging",
      "db-klima",
    ]);
  });

  it("klimabevis lagret på ingrediensens database-id teller på fil-id-en", async () => {
    // UUID-en slik den står i databasen (lest derfra, ikke regnet ut her).
    const dbId = "e13bf2bf-0389-59dd-9087-9a8fa7669b6f";
    const overlay = overlayFrom(
      { ...EMPTY, adminEvidence: [evidence("u-env", dbId, "environment", 1.79)] },
      ["ing-bonnespirer"],
    );
    const stores = withDbOverlay(fileStores({}), overlay);
    expect(
      (await stores.evidence.environmentFor("ing-bonnespirer")).map((e) => [e.id, e.subjectId]),
    ).toEqual([["u-env", "ing-bonnespirer"]]);
  });

  it("pris: databasens prisrad foran det committede Kassalapp-utvalget, ellers filene", async () => {
    const seeded = kassalappPriceSelection[0]!;
    const overlay = overlayFrom({
      ...EMPTY,
      priceSnapshots: [
        {
          ingredientId: "ing-mozzarella",
          ean: "7038010022364",
          productName: "Tine Norsk Mozzarella 250 g",
          store: "Meny",
          nokPerKg: 231.6,
          currency: "NOK",
          sourcePrice: 57.9,
          packageWeight: 250,
          packageUnit: "g",
          weightSource: "field",
          basis: "weight",
          url: null,
          retrievedAt: TS,
          sourceRecordId: "src-kassalapp",
          origin: "agent",
          lookupKey: "7038010022364",
          rationale: "Vanlig mozzarella.",
          createdBy: "arbeid",
          id: "00000000-0000-4000-8000-000000000001",
          createdAt: TS,
          retractedAt: null,
          retractedReason: null,
        },
      ],
    });
    const fromFiles = evidence("file-price", "ing-annet", "price", 10);
    const stores = withDbOverlay(
      {
        ...fileStores({}),
        evidence: {
          ...fileStores({}).evidence,
          priceFor: (id) => Promise.resolve(id === "ing-annet" ? [fromFiles] : []),
        },
      },
      overlay,
    );
    expect(await stores.evidence.priceFor!("ing-mozzarella")).toMatchObject([
      { dimension: "price", value: 231.6 },
    ]);
    expect(await stores.evidence.priceFor!(seeded.ingredientId)).toMatchObject([
      { dimension: "price", value: seeded.nokPerKg },
    ]);
    expect(await stores.evidence.priceFor!("ing-annet")).toEqual([fromFiles]);
    expect(await stores.evidence.priceFor!("ing-ukjent")).toEqual([]);
  });

  it("en versjonert Matvaretabellen-rad gir næring og tetthet når filene mangler dem", async () => {
    const overlay = overlayFrom({ ...EMPTY, nutritionSnapshots: [snapshot("ing-ny")] });
    const stores = withDbOverlay(
      fileStores({ ingredient: { id: "ing-ny", canonicalName: "Ny" } as Ingredient }),
      overlay,
    );
    const nutrition = await stores.evidence.nutritionFor("ing-ny");
    expect(nutrition.length).toBeGreaterThan(0);
    expect(nutrition.every((e) => e.dimension === "health" && e.subjectId === "ing-ny")).toBe(true);
    const density = overlay.snapshotDensityByIngredientId.get("ing-ny");
    expect((await stores.ingredients.getById("ing-ny"))?.densityGramPerMl).toBe(density);
    // Standardvekt per stykk følger raden på samme måte (ADR 0190 pkt. 5), når matvaren har den.
    const pieces = overlay.snapshotPieceWeightsByIngredientId.get("ing-ny");
    expect((await stores.ingredients.getById("ing-ny"))?.gramPerPiece).toBe(pieces?.gramPerPiece);
  });

  it("omregningen fra kokt til tørr følger raden (#932)", async () => {
    const row = matvaretabellenTestSnapshot.rows.find((item) => item.raw.foodId === "05.016")!;
    const pasta = { ...snapshot("ing-ny"), foodId: "05.016", row };
    const stores = withDbOverlay(
      fileStores({ ingredient: { id: "ing-ny", canonicalName: "Ny" } as Ingredient }),
      overlayFrom({ ...EMPTY, nutritionSnapshots: [pasta] }),
    );
    // Pasta har 133 kcal kokt og 347 tørr. FAO: 0,59 g/ml kokt.
    const { cookedForm } = (await stores.ingredients.getById("ing-ny"))!;
    expect(cookedForm?.dryFraction).toBeCloseTo(0.3833, 4);
    expect(cookedForm?.densityGramPerMl).toBe(0.59);
    // En rad som bare låner bort vekten, sier ingenting om kaloriene.
    const lent = { ...pasta, nutritionMatch: "proxy", usedFor: "volume_weight" } as const;
    const borrowed = overlayFrom({ ...EMPTY, nutritionSnapshots: [lent] });
    expect(borrowed.snapshotPieceWeightsByIngredientId.size).toBe(0);
  });

  it("en lånt vekt gir vekten som mangler, men aldri næring, og egen rad går foran (#723)", async () => {
    const lent = (foodId: string, usedFor: "volume_weight" | "piece_weight") => {
      const row = matvaretabellenTestSnapshot.rows.find((item) => item.raw.foodId === foodId)!;
      return { ...snapshot("ing-ny"), foodId, row, nutritionMatch: "proxy", usedFor } as const;
    };
    // Matvaretabellen: gul løk 1 dl = 55 g og 1 stk = 160 g, agurk 1 dl = 55 g og 1 stk = 325 g.
    const only = overlayFrom({
      ...EMPTY,
      nutritionSnapshots: [lent("06.042", "volume_weight"), lent("06.010", "piece_weight")],
    });
    expect(only.snapshotDensityByIngredientId.get("ing-ny")).toBe(0.55);
    expect(only.snapshotPieceWeightsByIngredientId.get("ing-ny")?.gramPerPiece).toBe(325);
    expect(only.snapshotNutritionByIngredientId.size).toBe(0);

    const own = overlayFrom({ ...EMPTY, nutritionSnapshots: [snapshot("ing-ny")] });
    const both = overlayFrom({
      ...EMPTY,
      nutritionSnapshots: [lent("06.042", "volume_weight"), snapshot("ing-ny")],
    });
    expect(both.snapshotDensityByIngredientId.get("ing-ny")).toBe(
      own.snapshotDensityByIngredientId.get("ing-ny") ?? 0.55,
    );
    expect(both.snapshotNutritionByIngredientId).toEqual(own.snapshotNutritionByIngredientId);
  });

  it("ingrediensens egen standardvekt går foran radens", async () => {
    const overlay = overlayFrom(EMPTY);
    const withWeights = {
      ...overlay,
      snapshotPieceWeightsByIngredientId: new Map([["ing-ny", { gramPerPiece: 99 }]]),
    };
    const own = withDbOverlay(
      fileStores({
        ingredient: { id: "ing-ny", canonicalName: "Ny", gramPerPiece: 5 } as Ingredient,
      }),
      withWeights,
    );
    expect((await own.ingredients.getById("ing-ny"))?.gramPerPiece).toBe(5);
    const missing = withDbOverlay(
      fileStores({ ingredient: { id: "ing-ny", canonicalName: "Ny" } as Ingredient }),
      withWeights,
    );
    expect((await missing.ingredients.getById("ing-ny"))?.gramPerPiece).toBe(99);
  });

  it("filenes egne næringstall går foran raden", async () => {
    const own = evidence("file-kcal", "ing-ny", "health", 250);
    const overlay = overlayFrom({ ...EMPTY, nutritionSnapshots: [snapshot("ing-ny")] });
    const stores = withDbOverlay(fileStores({ nutrition: [own] }), overlay);
    expect(await stores.evidence.nutritionFor("ing-ny")).toEqual([own]);
  });

  it("et datalån går foran raden (lånet er et bevisst valg)", () => {
    const borrower = INGREDIENT_DATA_BORROWS.find((b) => b.nutritionFromId !== undefined)!;
    const overlay = overlayFrom({
      ...EMPTY,
      nutritionSnapshots: [snapshot(borrower.ingredientId), snapshot("ing-ny")],
    });
    expect(overlay.snapshotNutritionByIngredientId.has(borrower.ingredientId)).toBe(false);
    expect(overlay.snapshotNutritionByIngredientId.has("ing-ny")).toBe(true);
  });

  it("kildedyr og datalån fra databasen går via portene skåringen allerede leser", async () => {
    const welfare: PipelineDbData["welfareSources"][number] = {
      ingredientId: "ing-mozzarella",
      sourceAnimal: "melkeku",
      rationale: "Mozzarella er laget av kumelk.",
    };
    const stores = withDbOverlay(
      fileStores({}),
      overlayFrom({ ...EMPTY, welfareSources: [welfare] }),
    );
    expect(await stores.welfareSources?.list()).toEqual([welfare]);
    expect(await stores.dataBorrows?.list()).toEqual([]);
  });

  describe("lån fra en slettet ingrediens (ADR 0174)", () => {
    // Database-id-en til dill, lest fra databasen; lånet er lagret på den, slettingen på fil-id-en.
    const DILL_DB_ID = "1395d672-0b84-534b-b41c-19ec19fcef24";
    const borrow = {
      ingredientId: "ing-ny",
      nutritionFromId: DILL_DB_ID,
      rationale: "Lignende urt.",
    };
    const deleted = { ingredientKey: "ing-mvt-dill", createdAt: TS };
    const recipe = { ingredients: [{ ingredientId: "ing-ny" }] } as Parameters<
      typeof recipeBorrowedNutrition
    >[0];
    const storesWith = (data: Partial<PipelineDbData>) =>
      withDbOverlay(
        fileStores({ nutrition: [evidence("dill-kcal", "ing-mvt-dill", "health", 43)] }),
        overlayFrom({ ...EMPTY, dataBorrows: [borrow], ...data }, ["ing-mvt-dill", "ing-ny"]),
      );

    it("gjelder ikke i pipelinen, men er tilbake når slettingen angres", async () => {
      const whileDeleted = await recipeBorrowedNutrition(
        recipe,
        storesWith({ deletedIngredients: [deleted] }),
      );
      expect(whileDeleted.size).toBe(0);
      const restored = await recipeBorrowedNutrition(recipe, storesWith({}));
      expect(restored.get("ing-ny")?.lenderId).toBe("ing-mvt-dill");
    });

    it("også et lån fra kode-seedet faller bort, og låntakerens egen rad brukes", async () => {
      const seeded = INGREDIENT_DATA_BORROWS.find((b) => b.nutritionFromId !== undefined)!;
      const data = {
        ...EMPTY,
        nutritionSnapshots: [snapshot(seeded.ingredientId)],
        deletedIngredients: [{ ingredientKey: seeded.nutritionFromId!, createdAt: TS }],
      };
      expect(overlayFrom(data).snapshotNutritionByIngredientId.has(seeded.ingredientId)).toBe(true);
      const stores = withDbOverlay(
        fileStores({ nutrition: [evidence("l", seeded.nutritionFromId!, "health", 1)] }),
        overlayFrom(data),
      );
      const borrowed = await recipeBorrowedNutrition(
        { ingredients: [{ ingredientId: seeded.ingredientId }] } as typeof recipe,
        stores,
      );
      expect(borrowed.size).toBe(0);
    });
  });

  it("redaktørens navn og kategori gjelder i pipelinen, og slettede ingredienser foreslås ikke", async () => {
    const files = fileStores({
      ingredient: {
        id: "ing-mvt-dill",
        canonicalName: "Dill, rå",
        category: "annet",
      } as Ingredient,
    });
    const candidates = ["ing-mvt-dill", "ing-mvt-yoghurt"].map((id) => ({ id }));
    files.ingredients.listCanonical = () =>
      Promise.resolve(candidates as Awaited<ReturnType<typeof files.ingredients.listCanonical>>);
    const stores = withDbOverlay(
      files,
      overlayFrom(
        {
          ...EMPTY,
          displayOverrides: [
            {
              // Overlegget står på databasens UUID, som i eldre rader.
              ingredientId: "1395d672-0b84-534b-b41c-19ec19fcef24",
              displayName: "Dill",
              category: "krydder_urter",
            },
          ],
          deletedIngredients: [{ ingredientKey: "ing-mvt-yoghurt", createdAt: TS }],
        },
        ["ing-mvt-dill", "ing-mvt-yoghurt"],
      ),
    );
    expect(await stores.ingredients.getById("ing-mvt-dill")).toMatchObject({
      canonicalName: "Dill",
      category: "krydder_urter",
    });
    expect((await stores.ingredients.listCanonical()).map((c) => c.id)).toEqual(["ing-mvt-dill"]);
  });

  it("avklarte datahull følger ingrediensen, også når de er lagret på databasens UUID", () => {
    const { closedGaps } = overlayFrom(
      {
        ...EMPTY,
        notApplicableGaps: [
          { ingredientId: createFixtureIdToUuidMapper()("ing-sirup"), dimension: "nutrition" },
        ],
      },
      ["ing-sirup"],
    );
    expect([...closedGaps]).toEqual([gapDimensionKey("ing-sirup", "nutrition")]);
  });

  it("leser bare databasen når miljøet har adresse og nøkkel", () => {
    expect(hasSupabaseEnv({})).toBe(false);
    expect(hasSupabaseEnv({ SUPABASE_URL: "https://x.supabase.co" })).toBe(false);
    expect(
      hasSupabaseEnv({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "k" }),
    ).toBe(true);
  });
});
