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

  it("auto-matcher en vare som SELV er en saus/pulver (markøren straffes ikke når søkeordet ER varen)", () => {
    const foods: MatchableFood[] = [
      { foodId: "10.177", foodName: "Chilisaus, søt" },
      { foodId: "12.018", foodName: "Bakepulver" },
    ];
    expect(bestAutoMatch(foods, "chilisaus").confident).toBe(true);
    expect(bestAutoMatch(foods, "chilisaus").best?.foodId).toBe("10.177");
    expect(bestAutoMatch(foods, "bakepulver").confident).toBe(true);
    expect(bestAutoMatch(foods, "bakepulver").best?.foodId).toBe("12.018");
  });

  it("beholder bearbeidings-straffen når søkeordet er en RÅVARE (gulrot slår ikke om til gulrotsaus)", () => {
    const foods: MatchableFood[] = [
      { foodId: "06.036", foodName: "Gulrot, rå" },
      { foodId: "Z.9", foodName: "Gulrotsaus" },
    ];
    expect(bestAutoMatch(foods, "gulrot").best?.foodId).toBe("06.036");
  });

  // --- Fase A-funn #2 (ADR 0153): norske variantnavn som tidligere bommet ---

  it("«koriander malt» treffer Korianderfrø (form-kompatibelt token-treff), ikke fersk koriander", () => {
    const foods: MatchableFood[] = [
      { foodId: "06.194", foodName: "Korianderfrø" },
      { foodId: "06.121", foodName: "Koriander, rå" },
    ];
    const result = bestAutoMatch(foods, "koriander malt");
    expect(result.best?.foodId).toBe("06.194");
    expect(result.confident).toBe(true);
  });

  it("«koriander» (uten form) treffer fortsatt den ferske råvaren, ikke frøene", () => {
    const foods: MatchableFood[] = [
      { foodId: "06.194", foodName: "Korianderfrø" },
      { foodId: "06.121", foodName: "Koriander, rå" },
    ];
    const result = bestAutoMatch(foods, "koriander");
    expect(result.best?.foodId).toBe("06.121");
    expect(result.confident).toBe(true);
  });

  it("er ærlig usikker når to kompatible hylleformer konkurrerer (malt → frø ELLER tørket)", () => {
    const foods: MatchableFood[] = [
      { foodId: "06.194", foodName: "Korianderfrø" },
      { foodId: "X.7", foodName: "Koriander, tørket" },
    ];
    const result = bestAutoMatch(foods, "koriander malt");
    expect(result.confident).toBe(false);
    expect(result.candidates.map((c) => c.foodId)).toContain("06.194");
    expect(result.candidates.map((c) => c.foodId)).toContain("X.7");
  });

  it("«kajennepepper» treffer «Pepper, cayenne, rød» (alias + sammensatt ord)", () => {
    const foods: MatchableFood[] = [
      { foodId: "06.165", foodName: "Pepper, cayenne, rød" },
      { foodId: "06.160", foodName: "Pepper, svart" },
    ];
    const result = bestAutoMatch(foods, "kajennepepper");
    expect(result.best?.foodId).toBe("06.165");
    expect(result.confident).toBe(true);
  });

  it("«laurbærblad» treffer «Laurbærblad, tørket» (hylleformen ER basisvaren)", () => {
    const foods: MatchableFood[] = [{ foodId: "06.177", foodName: "Laurbærblad, tørket" }];
    const result = bestAutoMatch(foods, "laurbærblad");
    expect(result.best?.foodId).toBe("06.177");
    expect(result.confident).toBe(true);
  });

  it("«laurbaerblad» (ASCII-slug) treffer også «Laurbærblad, tørket» (æ-folding)", () => {
    const foods: MatchableFood[] = [{ foodId: "06.177", foodName: "Laurbærblad, tørket" }];
    const result = bestAutoMatch(foods, "laurbaerblad");
    expect(result.best?.foodId).toBe("06.177");
    expect(result.confident).toBe(true);
  });

  it("tørkede belgfrukter auto-matches, men råvarianten vinner fortsatt når begge finnes", () => {
    const dried = bestAutoMatch([{ foodId: "06.029", foodName: "Erter, tørre" }], "erter");
    expect(dried.best?.foodId).toBe("06.029");
    expect(dried.confident).toBe(true);

    const both = bestAutoMatch(
      [
        { foodId: "06.029", foodName: "Erter, tørre" },
        { foodId: "06.028", foodName: "Erter, rå" },
      ],
      "erter",
    );
    expect(both.best?.foodId).toBe("06.028");
    expect(both.confident).toBe(true);
  });

  it("«hvitløkspulver»-spørring matcher ikke rå hvitløk (form-konflikt → review)", () => {
    const result = bestAutoMatch([{ foodId: "A.2", foodName: "Hvitløk, rå" }], "hvitløkspulver");
    expect(result.confident).toBe(false);
  });

  it("kokte/bearbeidede varianter auto-matches fortsatt IKKE uten råvare (gulrot → kokt = review)", () => {
    const result = bestAutoMatch([{ foodId: "06.718", foodName: "Gulrot, kokt" }], "gulrot");
    expect(result.confident).toBe(false);
  });
});
