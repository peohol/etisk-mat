import { describe, expect, it } from "vitest";
import { bestAutoMatch, rankFoodMatches, type MatchableFood } from "./matchFood";

const FOODS: MatchableFood[] = [
  { foodId: "06.036", foodName: "Gulrot, norsk, rå" },
  { foodId: "06.718", foodName: "Gulrot, kokt" },
  { foodId: "11.084", foodName: "Barnemat, middag, gulrot og potet, fra 4 mnd" },
  { foodId: "06.003", foodName: "Potet, høstpotet, rå" },
  { foodId: "06.274", foodName: "Potet, bakt" },
  { foodId: "02.001", foodName: "Egg, rå" },
];

describe("rankFoodMatches", () => {
  it("rangerer den rå basisvaren øverst og straffer sammensatte/bearbeidede navn", () => {
    const ranked = rankFoodMatches(FOODS, "gulrot");
    expect(ranked[0]?.foodId).toBe("06.036"); // rå, norsk
    // Barnemat («… og potet») er et bearbeidet/sammensatt treff og skal aldri vinne over basisvaren
    // (her faller den helt ut fordi straffen gjør scoren ≤ 0).
    expect(ranked[0]?.foodId).not.toBe("11.084");
    // Kokt gulrot rangeres under rå.
    const raIndex = ranked.findIndex((m) => m.foodId === "06.036");
    const koktIndex = ranked.findIndex((m) => m.foodId === "06.718");
    expect(raIndex).toBeLessThan(koktIndex);
  });

  it("foretrekker rå potet framfor bakt", () => {
    const ranked = rankFoodMatches(FOODS, "potet");
    expect(ranked[0]?.foodId).toBe("06.003");
  });

  it("gir «rå» et reelt løft (regresjonsvern: «å» er ikke et \\w-tegn)", () => {
    // To ellers like basisvare-treff der den ene er merket «rå». Uten råvare-bonusen ville de vært like.
    const ranked = rankFoodMatches(
      [
        { foodId: "X.1", foodName: "Spinat, rå" },
        { foodId: "X.2", foodName: "Spinat, frisk" },
      ],
      "spinat",
    );
    expect(ranked[0]?.foodId).toBe("X.1");
  });

  it("tomt navn gir ingen treff", () => {
    expect(rankFoodMatches(FOODS, "  ")).toEqual([]);
  });
});

describe("bestAutoMatch", () => {
  it("er trygg på et tydelig basisvare-treff (egg → Egg, rå)", () => {
    const result = bestAutoMatch(FOODS, "egg");
    expect(result.best?.foodId).toBe("02.001");
    expect(result.confident).toBe(true);
  });

  it("er trygg når rå basisvare slår en bearbeidet variant med klar margin (potet)", () => {
    const result = bestAutoMatch(FOODS, "potet");
    expect(result.best?.foodId).toBe("06.003");
    expect(result.confident).toBe(true);
  });

  it("er IKKE trygg når to likeverdige basisvarer konkurrerer (to rå potetsorter)", () => {
    const result = bestAutoMatch(
      [
        { foodId: "Y.1", foodName: "Potet, mandelpotet, rå" },
        { foodId: "Y.2", foodName: "Potet, amandine, rå" },
      ],
      "potet",
    );
    expect(result.confident).toBe(false);
    expect(result.candidates.length).toBeGreaterThan(1);
  });

  it("gir best=null uten relevante treff", () => {
    const result = bestAutoMatch(FOODS, "ananas");
    expect(result.best).toBeNull();
    expect(result.confident).toBe(false);
  });

  it("matcher ASCII-slugnavn mot aksentuerte katalognavn (diakritikk-folding)", () => {
    // Ingrediens-id-er er ASCII (ing-rodvinseddik, ing-jalapeno, ing-hvitlok), så det slug-utledede
    // søkenavnet mangler ø/å/ñ. Folding skal likevel gi et trygt basisvare-treff.
    const foods: MatchableFood[] = [
      { foodId: "A.1", foodName: "Rødvinseddik" },
      { foodId: "A.2", foodName: "Hvitløk, rå" },
      { foodId: "A.3", foodName: "Jalapeño, rå" },
    ];
    expect(bestAutoMatch(foods, "rodvinseddik").best?.foodId).toBe("A.1");
    expect(bestAutoMatch(foods, "rodvinseddik").confident).toBe(true);
    expect(bestAutoMatch(foods, "hvitlok").best?.foodId).toBe("A.2");
    expect(bestAutoMatch(foods, "jalapeno").best?.foodId).toBe("A.3");
  });
});
