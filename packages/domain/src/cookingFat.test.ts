import { describe, expect, it } from "vitest";
import {
  BREAD_OIL_PER_100_G,
  breadOilGrams,
  cookingFatGrant,
  estimatedQuantityNote,
  FAT_UPTAKE_PER_100_G,
  fryingFatGrams,
  hasEstimatedQuantityNote,
  isBread,
  mentionsDrizzling,
  standardPortionNote,
} from "./cookingFat";

/** Matvaretabellen, hentet 26.12.2026: fett og protein i g per 100 g, stekt i fett og stekt uten fett. */
const PAIRS = {
  omelett: { fried: { fat: 14.4, protein: 12.1 }, plain: { fat: 11.9, protein: 12.8 } },
  pannekaker: { fried: { fat: 5.7, protein: 8.1 }, plain: { fat: 2.9, protein: 8.3 } },
  kyllingfilet: { fried: { fat: 4.7, protein: 27.7 }, plain: { fat: 2.0, protein: 29.1 } },
  eggerore: { fried: { fat: 20.2, protein: 11.2 }, plain: { fat: 11.8, protein: 12.1 } },
};

/** Fettet maten har tatt opp per 100 g, når proteinet viser hvor mye vann som har dampet bort. */
const uptake = ({ fried, plain }: (typeof PAIRS)["omelett"]) =>
  fried.fat * (plain.protein / fried.protein) - plain.fat;

describe("stekefett fra Matvaretabellen (ADR 0184 pkt. 13, #728)", () => {
  it("tallene i regelen følger av parene i tabellen", () => {
    expect(uptake(PAIRS.omelett)).toBeCloseTo(3.3, 1);
    expect(uptake(PAIRS.pannekaker)).toBeCloseTo(2.9, 1);
    expect(uptake(PAIRS.kyllingfilet)).toBeCloseTo(2.9, 1);
    expect(uptake(PAIRS.eggerore)).toBeCloseTo(10.0, 1);
    expect(FAT_UPTAKE_PER_100_G).toEqual({ pan_frying: 3, oven_baking: 3, scrambled_eggs: 10 });
  });

  it("regner om fra fett til smør eller olje", () => {
    // 235 g × 3 % = 7,05 g fett; / 0,82 = 8,6 g smør.
    expect(fryingFatGrams("pan_frying", 235, 82)).toBe(9);
    // 600 g × 3 % = 18 g fett; / 0,99 = 18,2 g olje.
    expect(fryingFatGrams("pan_frying", 600, 99)).toBe(18);
    // Ovn, samme tall som panne: 768 g × 3 % = 23,04 g fett; / 0,99 = 23,3 g olje (#900).
    expect(fryingFatGrams("oven_baking", 768, 99)).toBe(23);
    // Eggerøre: 160 g × 10 % = 16 g fett; / 0,82 = 19,5 g smør.
    expect(fryingFatGrams("scrambled_eggs", 160, 82)).toBe(20);
  });

  it("uten grunnlag finnes det ingen mengde", () => {
    expect(fryingFatGrams("pan_frying", 0, 82)).toBeNull();
    expect(fryingFatGrams("pan_frying", Number.NaN, 82)).toBeNull();
    expect(fryingFatGrams("pan_frying", 235, 0)).toBeNull();
    expect(fryingFatGrams("pan_frying", 235, 120)).toBeNull();
    expect(fryingFatGrams("pan_frying", 10, 82)).toBeNull(); // 0,4 g
  });

  it("oljen over brød følger av tabellens bruschetta (pkt. 16)", () => {
    // 05.504 bruschetta og 05.060 loff, hentet 26.12.2026. All stivelsen kommer fra brødet.
    const bruschetta = { fat: 3.4, starch: 13.3 };
    const loaf = { fat: 3.4, starch: 44.8 };
    const bread = bruschetta.starch / loaf.starch;
    expect((bruschetta.fat - bread * loaf.fat) / bread).toBeCloseTo(BREAD_OIL_PER_100_G, 0);
    // 250 g × 8 / 100 = 20 g; 3 skiver à 40 g: 9,6 g.
    expect(breadOilGrams(250)).toBe(20);
    expect(breadOilGrams(120)).toBe(10);
    for (const grams of [0, 5, Number.NaN]) expect(breadOilGrams(grams)).toBeNull();
  });

  it("olje over brød har egen tillatelse, så regelen om stekefett utvides ikke til alle oljer", () => {
    expect(cookingFatGrant("bread_drizzle")).toBe("bread_oil_estimate");
    expect(cookingFatGrant("dish_drizzle")).toBe("dish_oil_estimate");
    for (const use of ["pan_frying", "scrambled_eggs", "bread_spread"] as const) {
      expect(cookingFatGrant(use)).toBe("cooking_fat_estimate");
    }
  });

  it("kjenner igjen brød, men ikke pasta, knekkebrød eller brødsmuler", () => {
    for (const name of ["Loff", "Pitabrød", "Brød, grovt", "Baguette", "Ciabatta", "Rundstykker"]) {
      expect(isBread(name), name).toBe(true);
    }
    for (const name of ["Pasta", "Knekkebrød", "Flatbrød", "Brødsmuler", "Tomat", "Hvetemel"]) {
      expect(isBread(name), name).toBe(false);
    }
  });

  it("kjenner igjen olje som dryppes over, men ikke til steking eller etter smak (pkt. 17)", () => {
    for (const note of ["til dryssing", "Til å dryppe over", "til ringling", "for drizzling"]) {
      expect(mentionsDrizzling([note]), note).toBe(true);
    }
    expect(mentionsDrizzling(["til steking", "etter smak", "Olive oil"])).toBe(false);
  });

  it("notatet sier at mengden er anslått, foran det som sto der", () => {
    expect(estimatedQuantityNote("til steking")).toBe("anslått mengde; til steking");
    expect(estimatedQuantityNote(null)).toBe("anslått mengde");
    const standIn = estimatedQuantityNote("til frityrsteking", "pommes frites");
    expect(standIn).toBe("anslått mengde ut fra pommes frites; til frityrsteking");
    expect(hasEstimatedQuantityNote({ note: standIn })).toBe(true);
    expect(hasEstimatedQuantityNote({ note: "anslått mengde; til steking" })).toBe(true);
    expect(hasEstimatedQuantityNote({ note: "til steking" })).toBe(false);
    expect(hasEstimatedQuantityNote({})).toBe(false);
  });

  it("fett på mat i ovnen har egen tillatelse (pkt. 18)", () => {
    expect(cookingFatGrant("oven_baking")).toBe("oven_fat_estimate");
    expect(cookingFatGrant("pan_frying")).toBe("cooking_fat_estimate");
  });

  it("notatet på en standardporsjon sier hvorfor mengden er et anslag (#770)", () => {
    const portion = "anslått mengde (kilden oppgir ingen), én vanlig porsjon per person";
    expect(standardPortionNote(undefined)).toBe(portion);
    const withNote = standardPortionNote("til servering");
    expect(withNote).toBe(`${portion}; til servering`);
    expect(hasEstimatedQuantityNote({ note: withNote })).toBe(true);
    // Kokt ris veier omtrent tre ganger så mye som tørr, så leseren må vite hva som er veid (#900).
    const rice = standardPortionNote("til servering", "Ris, polert, langkornet, tørr");
    expect(rice).toBe(
      "anslått mengde, veid tørr (kilden oppgir ingen), én vanlig porsjon per person; til servering",
    );
    expect(hasEstimatedQuantityNote({ note: rice })).toBe(true);
    expect(standardPortionNote(null, "Linser, røde, tørre")).toContain("veid tørr");
    for (const other of ["Loff, kjøpt", "Tørrfisk", "Aprikos, tørket"]) {
      expect(standardPortionNote(null, other)).toBe(portion);
    }
    // En lånt skivevekt står i notatet, også når agenten har skrevet et eget (#922).
    const lent = standardPortionNote("til servering", "Loff, kjøpt", true);
    expect(lent).toBe(`${portion}, vekten er lånt fra «Loff, kjøpt»; til servering`);
    expect(standardPortionNote(lent, "Loff, kjøpt", true)).toBe(lent);
    expect(standardPortionNote("anslått mengde", "Loff, kjøpt", true)).toBe(
      "anslått mengde; vekten er lånt fra «Loff, kjøpt»",
    );
    // Regnes linjen på nytt, blir ikke forklaringen gjentatt.
    expect(standardPortionNote(withNote)).toBe(withNote);
    expect(standardPortionNote("anslått mengde; til dryssing")).toBe(
      "anslått mengde; til dryssing",
    );
  });
});
