import { describe, expect, it } from "vitest";
import {
  NewIngredientNutritionSnapshot,
  nutritionSnapshotData,
  nutritionSnapshotFoodId,
  nutritionTableLookup,
} from "../dbSnapshot";
import usdaFile from "../fixtures/usda-sr-legacy.json";
import { computeSnapshotHash } from "../snapshotHash";
import { buildUsdaDataset, formatUsdaDataset, type UsdaFiles } from "./importUsda";
import { acquireUsdaSnapshot, usdaCandidates, usdaCatalogue, usdaSnapshotRow } from "./usdaDataset";
import { USDA_NUTRIENT_UNITS, USDA_TABLE } from "./usdaTable";

// Oppdiktede tall på USDAs filformat. De tester lesingen og omregningen, ikke hva USDA oppgir.
const AMOUNTS: Record<string, string> = {
  "1008": "11",
  "1062": "46",
  "1003": "0.51",
  "1004": "0.37",
  "1005": "1.75",
  "1079": "0.3",
  "2000": "1.26",
  "1258": "0.053",
  "1093": "2643",
  "1162": "74.8",
};
const HOT_SAUCE = "900001";
const NO_FIBRE = "900002";
const BURGER = "900003";
const PEPPER_SOUP = "900004";

const nutrientRows = (foodId: string, skip: string[] = []) =>
  Object.entries(AMOUNTS)
    .filter(([id]) => !skip.includes(id))
    .map(([id, amount]) => `"1","${foodId}","${id}","${amount}","3","${id === "1093" ? 2 : 1}"`);

const UNIT_NAMES: Record<string, string> = { g: "G", mg: "MG", µg: "UG", kcal: "KCAL", kJ: "kJ" };
const FILES: UsdaFiles = {
  "food.csv": [
    '"fdc_id","data_type","description","food_category_id","publication_date"',
    `"${HOT_SAUCE}","sr_legacy_food","Sauce, ready-to-serve, ""pepper"" or hot","6","2019-04-01"`,
    `"${NO_FIBRE}","sr_legacy_food","Sauce, without fibre","6","2019-04-01"`,
    `"${BURGER}","sr_legacy_food","Fast food, hamburger","21","2019-04-01"`,
    `"${PEPPER_SOUP}","sr_legacy_food","Soup, pepper","6","2019-04-01"`,
  ].join("\r\n"),
  "food_category.csv":
    '"id","code","description"\n"6","0600","Soups, Sauces, and Gravies"\n"21","2100","Fast Foods"\n',
  "food_nutrient.csv": [
    '"id","fdc_id","nutrient_id","amount","data_points","derivation_id"',
    ...nutrientRows(HOT_SAUCE),
    ...nutrientRows(NO_FIBRE, ["1079"]),
    ...nutrientRows(BURGER),
    ...nutrientRows(PEPPER_SOUP),
    `"1","${HOT_SAUCE}","9999","5","1","1"`,
  ].join("\n"),
  "food_nutrient_derivation.csv":
    '"id","code","description","source_id"\n"1","A","Analytical","1"\n"2","BFZN","Based on another form","4"\n',
  "nutrient.csv": [
    '"id","name","unit_name","nutrient_nbr","rank"',
    ...Object.entries(USDA_NUTRIENT_UNITS).map(([id, unit]) => `"${id}","x","${UNIT_NAMES[unit]}"`),
  ].join("\n"),
};
const dataset = buildUsdaDataset(FILES, {
  sourceFile: "test.zip",
  retrievedAt: "2026-12-29T08:00:00.000Z",
});
const catalogue = usdaCatalogue(JSON.parse(formatUsdaDataset(dataset)));

async function hotSauceSnapshot(extra: Record<string, unknown> = {}) {
  const acquired = await acquireUsdaSnapshot(HOT_SAUCE, { catalogue });
  if (!acquired.ok) throw new Error(acquired.message);
  return {
    ingredientId: "ing-saus",
    ingredientName: "Saus",
    sourceRecordId: "src-usda-fooddata-central" as const,
    foodId: HOT_SAUCE,
    foodName: acquired.foodName,
    row: acquired.row,
    sourceCodes: acquired.sourceCodes,
    origin: "agent",
    lookupKey: `fdc:${HOT_SAUCE}`,
    nutritionMatch: "same_food" as const,
    rationale: "Samme vare.",
    createdBy: "arbeid",
    ...extra,
  };
}

describe("næring fra USDA når Matvaretabellen mangler matvaren (#941)", () => {
  it("importen utelater ferdigmat og matvarer som mangler et tall vi trenger", () => {
    expect(dataset.foods.map((food) => food[0])).toEqual([HOT_SAUCE, PEPPER_SOUP]);
    expect(dataset._meta.omitted).toEqual({
      "ferdigmat, barnemat og restaurantmat": 1,
      "mangler et tall vi trenger": 1,
    });
    expect(dataset.methods).toEqual({ A: "Analytical", BFZN: "Based on another form" });
  });

  it("importen stopper når USDA bruker en annen enhet eller et annet filformat", () => {
    const withFile = (name: keyof UsdaFiles, from: string, to: string) => () =>
      buildUsdaDataset({ ...FILES, [name]: FILES[name].replace(from, to) }, dataset._meta);
    expect(withFile("nutrient.csv", '"1093","x","MG"', '"1093","x","G"')).toThrow(/1093/);
    expect(withFile("food_nutrient.csv", '"amount"', '"value"')).toThrow(/amount/);
  });

  it("regner om til våre enheter: salt fra natrium, og karbohydrat uten fiber", async () => {
    const snapshot = NewIngredientNutritionSnapshot.parse(await hotSauceSnapshot());
    const data = nutritionSnapshotData({ ...snapshot, id: "3f2a9c1e-0000-4000-8000-000000000000" });
    const values = Object.fromEntries(data.evidence.map((item) => [item.valueUnit, item.value]));
    // Regnet for hånd: 2,643 g natrium × 2,5 = 6,6075 g salt. 1,75 g − 0,3 g fiber = 1,45 g.
    expect(values).toEqual({
      kcal: 11,
      kJ: 46,
      g_protein: 0.51,
      g_fat: 0.37,
      g_carbohydrate: 1.45,
      g_fiber: 0.3,
      g_total_sugar: 1.26,
      g_sugar: 1.26,
      g_saturated_fat: 0.053,
      g_salt: 6.6075,
      mg_vitamin_c: 74.8,
    });
    const salt = data.evidence.find((item) => item.valueUnit === "g_salt")!;
    expect(salt.claim).toBe(
      `Salt (NaCl): 6.6075 g per 100 g (USDA FoodData Central, matvare ${HOT_SAUCE})`,
    );
    expect(salt.notes).toBe(
      "Regnet ut fra USDAs tall: natrium × 2,5. USDA-kode for metoden: BFZN.",
    );
    expect(salt.source.sourceRecordId).toBe("src-usda-fooddata-central");
    expect(salt.source.url).toContain(HOT_SAUCE);
    expect(salt.confidence).toBe(0.7);
    expect(data).toMatchObject({ reserveTableTitle: "USDA FoodData Central", massSources: [] });
    expect(data.edibleFraction).toBeUndefined();
  });

  it("en stedfortreder får lavere sikkerhet, som for Matvaretabellen", async () => {
    const snapshot = await hotSauceSnapshot({ nutritionMatch: "proxy" });
    const data = nutritionSnapshotData({
      ...NewIngredientNutritionSnapshot.parse(snapshot),
      id: "3f2a9c1e-0000-4000-8000-000000000001",
    });
    // 0,7 × 0,6 = 0,42 → taket på 0,4.
    expect(new Set(data.evidence.map((item) => item.confidence))).toEqual(new Set([0.4]));
    expect(data.standInFoodName).toBe('Sauce, ready-to-serve, "pepper" or hot');
  });

  it("USDA gir aldri vekt, og oppslaget må peke på USDA", async () => {
    const valid = (extra: Record<string, unknown>) =>
      hotSauceSnapshot(extra).then((row) => NewIngredientNutritionSnapshot.safeParse(row).success);
    expect(await valid({})).toBe(true);
    expect(await valid({ usedFor: "volume_weight", nutritionMatch: "proxy" })).toBe(false);
    expect(await valid({ lookupKey: `mvt:${HOT_SAUCE}` })).toBe(false);
    expect(await valid({ sourceRecordId: "src-ukjent" })).toBe(false);
    // Vekt og spiselig andel slås opp med denne, som bare kjenner Matvaretabellen.
    expect(nutritionSnapshotFoodId(`fdc:${HOT_SAUCE}`)).toBeNull();
  });

  it("oppslagsnøkkelen sier hvilken tabell matvaren er i", () => {
    expect(nutritionTableLookup(" FDC:174527 ")).toEqual({ table: USDA_TABLE, foodId: "174527" });
    expect(nutritionTableLookup("mvt:01.329")?.table.title).toBe("Matvaretabellen");
    expect(nutritionTableLookup("fdc:17-45")).toBeNull();
    expect(nutritionTableLookup("ing-mvt-melk")).toBeNull();
  });

  it("søker på engelsk, og et tall kilden mangler, er null", async () => {
    const result = await usdaCandidates("hot sauce", { catalogue });
    expect(result).toMatchObject({
      ok: true,
      candidates: [
        {
          foodId: HOT_SAUCE,
          group: "Soups, Sauces, and Gravies",
          nutrientsPer100g: { g_salt: 6.6075, g_added_sugar: null },
        },
      ],
    });
    // Navnet der ordet står i hovedleddet, er ikke nødvendigvis først; hele ord og korte navn går foran.
    const pepper = await usdaCandidates("pepper", { catalogue });
    expect(pepper.ok && pepper.candidates.map((food) => food.foodId)).toEqual([
      PEPPER_SOUP,
      HOT_SAUCE,
    ]);
    expect(await acquireUsdaSnapshot("1", { catalogue })).toMatchObject({ code: "not_found" });
  });

  it("den lagrede tabellen er uendret siden importen, og hver matvare kan brukes", () => {
    expect(usdaFile._meta.contentHash).toBe(computeSnapshotHash(usdaFile.foods));
    const stored = usdaCatalogue(usdaFile);
    // USDAs egen telling: 7793 matvarer i pakken.
    const omitted = Object.values(usdaFile._meta.omitted).reduce((sum, count) => sum + count, 0);
    expect(stored.byId.size + omitted).toBe(7793);
    for (const food of stored.dataset.foods) {
      USDA_TABLE.nutrients(usdaSnapshotRow(stored.dataset, food).raw);
    }
  });

  it("sterk chilisaus har tallene Kunnskap leste i USDAs egen fil (#941)", async () => {
    const result = await usdaCandidates("sauce pepper hot");
    const sauce = result.ok && result.candidates.find((food) => food.foodId === "174527");
    // 2643 mg natrium × 2,5 = 6,6075 g salt. 1,75 g − 0,3 g fiber = 1,45 g karbohydrat.
    expect(sauce).toMatchObject({
      foodName: "Sauce, ready-to-serve, pepper or hot",
      nutrientsPer100g: {
        kcal: 11,
        g_protein: 0.51,
        g_fat: 0.37,
        g_saturated_fat: 0.052,
        g_carbohydrate: 1.45,
        g_salt: 6.6075,
      },
    });
    expect(await acquireUsdaSnapshot("174527")).toMatchObject({ ok: true });
  });
});
