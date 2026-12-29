import { describe, expect, it } from "vitest";
import { isCannedCategory, liquidPackingFromIngredients } from "./liquidPacking";
import {
  disputedPackageSizes,
  productPricePerKg,
  withSharedPackageSize,
  type PricedProductInput,
} from "./price";

const categories = (...names: string[]) => names.map((name) => ({ name }));
const CANNED = categories("Middagstilbehør", "Hermetisk grønt", "Hermetisk sopp");

// Ingredienslistene er hentet fra Kassalapp 28.12.2026.
describe("liquidPackingFromIngredients (#870)", () => {
  it.each([
    ["Champignon 62 %, vann, salt, surhetsregulerende middel e330.", 0.62],
    ["Maiskorn (83,8 %), vann (15,9 %), salt.", 0.838],
    ["Mandarinbåter (56 %), vann, sukker, surhetsregulerende middel e330.", 0.56],
    ["Kikerter* (60,5 %), vann (39 %), salt, antioksidant (E 300).", 0.605],
    [" kikerter 60 %, vann og salt.", 0.6],
    ["Ingredienser: Kapers (55 %), vann, eddik, salt", 0.55],
  ])("leser andelen: %s", (list, fraction) => {
    expect(liquidPackingFromIngredients(list)?.fraction).toBeCloseTo(fraction, 6);
  });

  it.each(["Kikerter, vann, salt.", "Majs, vatten/vann, salt.", "Kapers, vann, eddik, salt."])(
    "ligger i væske, men andelen er ukjent: %s",
    (list) => expect(liquidPackingFromIngredients(list)).toEqual({}),
  );

  it.each([
    "Bønner (50%), vann, tomatpuré (15%), sukker, modifisert maisstivelse, eddik",
    "champignon (40%), vann, fløte (melk), salt",
    "Tunfisk (65 %), vann, sukker, løk, solsikkeolje, chili (3,2 %)",
    "Hakkede tomater 65 %, tomatjuice 35 %, surhetsregulerende middel",
    "Vann, pintobønner, løk, salt",
    "Ananas, ananasjuice.",
    "Kikerter.",
    "",
    null,
  ])("er ikke en vare i lake: %s", (list) => {
    expect(liquidPackingFromIngredients(list)).toBeUndefined();
  });
});

describe("isCannedCategory", () => {
  it("gjelder hermetikk, men ikke hermetiske tomater eller ferdigretter", () => {
    expect(isCannedCategory(CANNED)).toBe(true);
    expect(isCannedCategory(categories("Dessert", "Hermetisk frukt og bær"))).toBe(true);
    expect(isCannedCategory(categories("Hermetisk grønt", "Hermetiske tomater"))).toBe(false);
    expect(isCannedCategory(categories("Middag", "Middagshermetikk"))).toBe(false);
    expect(isCannedCategory(null)).toBe(false);
  });
});

describe("hermetikk i væske prises uten væsken (#870)", () => {
  const mushrooms = (extra: Partial<PricedProductInput> = {}): PricedProductInput => ({
    name: "Champignon skivet 184g First Price",
    weight: 184,
    weight_unit: "g",
    currentPrice: 9.9,
    category: CANNED,
    ingredients: "Champignon 62 %, vann, salt, surhetsregulerende middel e330.",
    ...extra,
  });

  it("de to varene fra saken gir 86,8 og 69,7 kr/kg", () => {
    // 9,90 / (0,184 × 0,62) = 86,78
    const sliced = productPricePerKg(mushrooms());
    expect(sliced).toMatchObject({ ok: true, package: { unit: "g", source: "drained_share" } });
    expect(sliced.ok && sliced.nokPerKg).toBeCloseTo(86.78, 2);
    // 15,90 / (0,4 × 0,57) = 69,74
    const whole = productPricePerKg(
      mushrooms({
        name: "Champignon hel 400g First Price",
        weight: 400,
        currentPrice: 15.9,
        ingredients: "Champignon 57 %, vann, salt, surhetsregulerende middel e330.",
      }),
    );
    expect(whole.ok && whole.nokPerKg).toBeCloseTo(69.74, 2);
  });

  it("oppgitt avrent vekt går foran andelen", () => {
    expect(productPricePerKg(mushrooms({ description: "Avrent vekt: 115 g" }))).toMatchObject({
      package: { weight: 115, source: "drained" },
    });
  });

  it("mangler andelen, avvises varen", () => {
    expect(productPricePerKg(mushrooms({ ingredients: "Champignon, vann, salt." }))).toEqual({
      ok: false,
      reason: "drained_weight_unknown",
    });
  });

  it("gjelder alle butikkene med samme strekkode, også der listen mangler", () => {
    const rows = [
      mushrooms(),
      mushrooms({ ingredients: null, category: null, currentPrice: 12.9 }),
    ];
    const [, other] = withSharedPackageSize("7311041084380", rows);
    const price = productPricePerKg(other!);
    // 12,90 / (0,184 × 0,62) = 113,08
    expect(price.ok && price.nokPerKg).toBeCloseTo(113.08, 2);
  });

  it("er butikkene uenige om andelen, avvises varen", () => {
    const rows = [mushrooms(), mushrooms({ ingredients: "Champignon 50 %, vann, salt." })];
    expect(productPricePerKg(withSharedPackageSize("7311041084380", rows)[0]!)).toEqual({
      ok: false,
      reason: "drained_weight_unknown",
    });
  });

  it("endrer ikke varer der vannet er en del av maten", () => {
    const coconut = {
      name: "Kokosmelk 250ml Eldorado",
      weight: 250,
      weight_unit: "ml",
      currentPrice: 15,
      category: categories("Middagstilbehør", "Kokosmelk"),
      ingredients: "Kokosnøttekstrakt 76 %, vann.",
    };
    // 15 / 0,25 l
    expect(productPricePerKg(coconut, { densityGramPerMl: 1 })).toMatchObject({ nokPerKg: 60 });
    const beans = mushrooms({
      name: "Tomatbønner 415g Heinz",
      weight: 415,
      ingredients: "Bønner (50%), vann, tomatpuré (15%), sukker, eddik",
    });
    expect(productPricePerKg(beans)).toMatchObject({ package: { weight: 415, source: "field" } });
  });
});

describe("ferdig kraft prises etter hvor mye kraft pakningen gir (#871)", () => {
  const STOCK = { readyStock: true, densityGramPerMl: 1 };
  const row = (extra: Partial<PricedProductInput>): PricedProductInput => ({
    name: "Grønnsaksbuljong Klar 4l Maggi",
    weight: 80,
    weight_unit: "g",
    currentPrice: 21.9,
    ...extra,
  });
  const maggi = withSharedPackageSize("8585002445650", [
    row({}),
    row({
      name: "GRØNNSAKSBULJONG Klar 4l maggi",
      weight: 4000,
      weight_unit: "ml",
      currentPrice: 19.9,
    }),
    row({ name: "Klar grønnsaksbuljong 80 g", weight: 4, weight_unit: "l", currentPrice: 19.4 }),
  ]);
  const pricesFor = (rows: readonly PricedProductInput[], ctx: object) =>
    rows.map((item) => {
      const price = productPricePerKg(item, ctx);
      return price.ok ? Number(price.nokPerKg.toFixed(3)) : price.reason;
    });

  it("80 g terninger som gir 4 l, koster omtrent 5,5 kr per kilo kraft", () => {
    // 21,90 / 4 = 5,475, 19,90 / 4 = 4,975 og 19,40 / 4 = 4,85
    expect(pricesFor(maggi, STOCK)).toEqual([5.475, 4.975, 4.85]);
  });

  it("utbyttet en annen butikk oppgir, gjelder når navnet bare har vekten", () => {
    const rows = withSharedPackageSize("8585002445650", [
      row({ name: "Klar grønnsaksbuljong 80 g" }),
      row({ name: "Klar grønnsaksbuljong 80 g", weight: 4, weight_unit: "l" }),
    ]);
    expect(productPricePerKg(rows[0]!, STOCK)).toMatchObject({
      package: { weight: 4, unit: "l", source: "other_store" },
    });
  });

  it.each([
    { name: "Kyllingbuljong 80g Toro" },
    { name: "Soppbuljong 6stk Terning Knorr", weight: 6, weight_unit: "piece" },
    { name: "Buljong 10 terninger à 5 dl", weight: null, weight_unit: null },
    { name: "Grønnsaksfond Konsentrert 1l Oscar", weight: 1000, weight_unit: "ml" },
  ])("er bare tørrvekten eller konsentratet kjent, avvises varen: $name", (extra) => {
    expect(productPricePerKg(row(extra), STOCK)).toEqual({
      ok: false,
      reason: "stock_yield_unknown",
    });
  });

  const EAN = "8585002445650";
  const inStores = (...rows: Array<Partial<PricedProductInput>>) =>
    withSharedPackageSize(EAN, rows.map(row));
  const DL5 = { weight: 5, weight_unit: "dl" };

  it("volumet av én terning eller et konsentrat gjelder aldri hele pakningen i en annen butikk", () => {
    const cubes = { name: "Grønnsaksbuljong 80g" };
    const perCube = { name: "Buljong 10 terninger à 5 dl", ...DL5 };
    expect(pricesFor(inStores(cubes, perCube), STOCK)).toEqual(
      Array(2).fill("stock_yield_unknown"),
    );
    // Raden selv sier ikke at tallet gjelder én terning, men det gjør den andre butikken.
    const unlabelled = { name: "Buljong 10stk", ...DL5 };
    expect(pricesFor(inStores(unlabelled, perCube), STOCK)).toEqual(
      Array(2).fill("stock_yield_unknown"),
    );
    // Oppgir en butikk hele utbyttet, gjelder det: 21,90 / 5 = 4,38.
    const whole = { name: "Buljong", weight: 5, weight_unit: "l" };
    expect(pricesFor(inStores(perCube, whole), STOCK)).toEqual([4.38, 4.38]);

    const bottle = { name: "Grønnsaksfond 1l", weight: 1, weight_unit: "l" };
    const concentrate = { name: "Grønnsaksfond Konsentrert 1l", weight: 1, weight_unit: "l" };
    expect(pricesFor(inStores(bottle, concentrate), STOCK)).toEqual(
      Array(2).fill("stock_yield_unknown"),
    );
  });

  it("er butikkene uenige om utbyttet, avvises varen, også når tørrvekten spriker", () => {
    const names = { name: "Buljong" };
    const rows = inStores(
      { ...names, weight: 80 },
      { ...names, weight: 120 },
      { ...names, weight: 4, weight_unit: "l" },
      { ...names, weight: 8, weight_unit: "l" },
    );
    expect(pricesFor(rows, STOCK)).toEqual(Array(4).fill("package_size_disputed"));
    expect(disputedPackageSizes(rows[0]!, STOCK)).toMatchObject([{ weight: 4 }, { weight: 8 }]);
    // Bare tørrvekten spriker: utbyttet er likevel kjent. 21,90 / 4 = 5,475.
    expect(
      pricesFor(
        inStores(names, { ...names, weight: 120 }, { ...names, weight: 4, weight_unit: "l" }),
        STOCK,
      ),
    ).toEqual([5.475, 5.475, 5.475]);
  });

  it("ferdig kraft på flaske prises som før", () => {
    const ready = row({
      name: "Kyllingfond 500ml",
      weight: 500,
      weight_unit: "ml",
      currentPrice: 64.9,
    });
    expect(productPricePerKg(ready, STOCK)).toMatchObject({ nokPerKg: 129.8 });
  });

  it("for andre ingredienser er 80 g og 4 l to ulike ting, så varen avvises", () => {
    expect(new Set(pricesFor(maggi, { densityGramPerMl: 1 }))).toEqual(
      new Set(["package_size_disputed"]),
    );
  });

  it("vanlige varer i kilo og liter endres ikke", () => {
    const oil = withSharedPackageSize("7038010000737", [
      row({ name: "Rapsolje", weight: 1, weight_unit: "l", currentPrice: 46 }),
      row({ name: "Rapsolje", weight: 920, weight_unit: "g", currentPrice: 46 }),
    ]);
    // 46 / (1 l × 0,92) = 46 / 0,92 kg = 50
    expect(pricesFor(oil, { densityGramPerMl: 0.92 })).toEqual([50, 50]);
  });
});
