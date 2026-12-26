import { describe, expect, it } from "vitest";
import {
  hasPackageWeightNote,
  isPackageUnit,
  lineWeightIncludesInedible,
  packageWeight,
  packageWeightGrant,
  packageWeightNote,
  statesMassOrVolume,
  wholeItemsCountedInText,
  type PackageItem,
  type RecipeIngredient,
} from "./index";

const item = (override: Partial<PackageItem> = {}): PackageItem => ({
  productName: "Spinat hakket 450g",
  packageWeight: 450,
  packageUnit: "g",
  weightSource: "field",
  basis: "weight",
  itemForm: "edible",
  ...override,
});

describe("packageWeight", () => {
  // Regnet ut for hånd: 0,45 kg = 450 g, 0,5 l × 0,92 g/ml = 460 g, 1 kg med 40 % spiselig = 400 g.
  it.each([
    ["gram", item(), {}, 450, "contents"],
    ["kilo", item({ packageWeight: 0.45, packageUnit: "kg" }), {}, 450, "contents"],
    [
      "volum med tetthet",
      item({ packageWeight: 0.5, packageUnit: "l", basis: "volume" }),
      { densityGramPerMl: 0.92 },
      460,
      "contents",
    ],
    ["avrent vekt", item({ packageWeight: 240, weightSource: "drained" }), {}, 240, "drained"],
    [
      "hel vare med skall",
      item({ packageWeight: 1000, itemForm: "whole" }),
      { edibleFraction: 0.4 },
      400,
      "edible",
    ],
  ] as const)("%s", (_name, observation, facts, grams, kind) => {
    expect(packageWeight(observation, "pakke", facts)).toEqual({ ok: true, grams, kind });
  });

  it.each([
    ["ingen pris", undefined, {}, "missing_price"],
    [
      "volum uten tetthet",
      item({ packageUnit: "ml", basis: "volume" }),
      { edibleFraction: 1 },
      "missing_density",
    ],
    [
      "stykkvare",
      item({ packageWeight: 6, packageUnit: "stk", basis: "piece" }),
      {},
      "sold_by_piece",
    ],
    ["ukjent om den er hel", item({ itemForm: undefined }), {}, "unknown_edible_share"],
    ["hel, ukjent andel", item({ itemForm: "whole" }), {}, "unknown_edible_share"],
  ] as const)("%s gir ingen vekt", (_name, observation, facts, reason) => {
    expect(packageWeight(observation, "pakke", facts)).toEqual({ ok: false, reason });
  });

  // «1 boks» av en flerpakning er én boks, ikke alle: 3 × 198 g = 594 g i alt.
  it.each([
    ["Maiskorn 3x198g Eldorado", "boks", 594, "field", { ok: true, grams: 198, kind: "contents" }],
    ["Tunfisk 3 x 56 g", "boks", 120, "drained", { ok: true, grams: 40, kind: "drained" }],
    ["Maiskorn 3x198g Eldorado", "pakke", 594, "field", { ok: false, reason: "multipack" }],
    ["Maiskorn 3x198g Eldorado", "boks", 198, "field", { ok: false, reason: "multipack" }],
    ["Maiskorn 3pk Eldorado", "boks", 594, "field", { ok: false, reason: "multipack" }],
    ["Tomater Hakket 400gx3", "boks", 1200, "field", { ok: true, grams: 400, kind: "contents" }],
    ["Tomater 400g x 3", "boks", 1200, "field", { ok: true, grams: 400, kind: "contents" }],
    ["Tomater 400g x 3", "boks", 400, "field", { ok: false, reason: "multipack" }],
    ["Mais 3 pack 594g", "boks", 594, "field", { ok: false, reason: "multipack" }],
    ["Kikerter 3-pakning 1140g", "boks", 1140, "field", { ok: false, reason: "multipack" }],
    ["Cola 20stk 330ml", "boks", 6600, "field", { ok: false, reason: "multipack" }],
    // Avrent 56 g får plass i én boks på 80 g, så den kan gjelde bare den ene.
    ["Tunfisk 3x80g", "boks", 56, "drained", { ok: false, reason: "multipack" }],
    ["Tunfisk 3x80g", "boks", 168, "drained", { ok: true, grams: 56, kind: "drained" }],
    // Ikke flerpakninger: «x» i et ord, og antall stykker inni pakken.
    ["Spinat Max 450g", "pakke", 450, "field", { ok: true, grams: 450, kind: "contents" }],
    ["Pølser 8stk 600g", "pakke", 600, "field", { ok: true, grams: 600, kind: "contents" }],
  ] as const)(
    "flerpakning: %s, 1 %s av %i g",
    (productName, unit, weight, weightSource, expected) => {
      const observation = item({ productName, packageWeight: weight, weightSource });
      expect(packageWeight(observation, unit, {})).toEqual(expected);
    },
  );
});

it("bare beholdere varen selges i, er pakker", () => {
  expect(["pakke", "boks", "pose"].every(isPackageUnit)).toBe(true);
  expect(["skive", "fedd", "potte", "glass", null, undefined].some(isPackageUnit)).toBe(false);
});

it("«1 bunt» og «1 brød» krever regelen for hele salgsenheter, ikke den for pakker", () => {
  expect(["pakke", "boks"].map(packageWeightGrant)).toEqual(["package_weight", "package_weight"]);
  expect(["bunt", "brød"].map(packageWeightGrant)).toEqual([
    "whole_item_weight",
    "whole_item_weight",
  ]);
  // 40 g bladpersille med stilk, 66 % spiselig: 40 × 0,66 = 26,4 g.
  const parsley = item({ productName: "Bladpersille 40g pakke", packageWeight: 40 });
  expect(
    packageWeight({ ...parsley, itemForm: "whole" }, "bunt", { edibleFraction: 0.66 }),
  ).toEqual({ ok: true, grams: 26, kind: "edible" });
});

it.each([
  ["brød", 1, "1 loaf of Italian or French bread, sliced ½ inch thick on the bias", true],
  ["brød", 2, "2 large baguettes", true],
  ["brød", 1, "A crusty French baguette, cut into slices", true],
  ["brød", 0.5, "1/2 loaf Italian bread", true],
  ["brød", 3, "tre store brød", true],
  ["bunt", 1, "1 bunch parsley (Italian or curly)", true],
  // Antallet teller skiver, biter eller mål, ikke hele varer.
  ["brød", 2, "2 slices of baguette", false],
  ["brød", 2, "2 skiver brød", false],
  ["brød", 2, "2 baguette slices", false],
  ["brød", 2, "2 baguette-skiver", false],
  ["brød", 2, "2 pieces baguette", false],
  ["brød", 1, "1 cup bread cubes from a loaf", false],
  ["brød", 2, "2 slices from 1 loaf", false],
  ["bunt", 1, "1 cup parsley", false],
  // Et annet antall enn linjens, og tekst uten antall.
  ["brød", 2, "1 loaf of bread", false],
  ["brød", 1, "helt brød", false],
] as const)("%s × %d i «%s»: %s", (unit, count, sourceLine, expected) => {
  expect(wholeItemsCountedInText(unit, count, [sourceLine])).toBe(expected);
});

it("notatet sier vekten per pakke, og kjennes igjen på linjen", () => {
  const contents = { grams: 450, kind: "contents" } as const;
  expect(packageWeightNote("pakke", contents, null)).toBe("vanlig norsk pakke, 450 g");
  expect(packageWeightNote("boks", { grams: 240, kind: "drained" }, "skylt")).toBe(
    "vanlig norsk boks, 240 g avrent; skylt",
  );
  const line: RecipeIngredient = {
    ingredientId: "ing-spinat",
    displayQuantity: 2,
    displayUnit: "stk",
    countedUnit: "pakke",
    canonicalQuantity: 900,
    canonicalUnit: "g",
    note: packageWeightNote("pakke", contents, null),
    optional: false,
  };
  expect(hasPackageWeightNote(line)).toBe(true);
  expect(hasPackageWeightNote({ ...line, canonicalQuantity: 800 })).toBe(false);
  expect(hasPackageWeightNote({ ...line, note: "frossen" })).toBe(false);
  // Pakkevekten er alt spiselig vekt, også når kilden nevner skallet.
  const withShell = { ...line, sourceLines: ["2 packs of shrimp with shells"] };
  expect(lineWeightIncludesInedible(withShell)).toBe(false);
  expect(lineWeightIncludesInedible({ ...withShell, note: "frossen" })).toBe(true);
});

it.each([
  ["1 pack (10 oz) frozen spinach", true],
  ["1 boks tomater à 400 g", true],
  ["1 pakke (2,5 dl) fløte", true],
  ["1 pack of frozen spinach, or, better, a moderate amount of fresh spinach", false],
  ["2 bokser kikerter", false],
])("statesMassOrVolume: «%s» → %s", (text, expected) => {
  expect(statesMassOrVolume(text)).toBe(expected);
});
