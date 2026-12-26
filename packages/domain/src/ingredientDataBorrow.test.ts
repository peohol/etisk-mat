import { describe, expect, it } from "vitest";
import type { EvidenceItem } from "./evidence";
import {
  IngredientDataBorrow,
  dropBorrowsFromDeletedLenders,
  expandIngredientDataBorrows,
  type DataBorrowContext,
} from "./ingredientDataBorrow";

function healthEvidence(
  id: string,
  subjectId: string,
  valueUnit: string,
  value: number,
): EvidenceItem {
  return {
    id,
    subjectType: "ingredient",
    subjectId,
    claim: `${valueUnit}: ${value} per 100 g`,
    dimension: "health",
    value,
    valueUnit,
    valueBasis: "per_100g",
    confidence: 0.85,
    retrievedAt: "2026-06-29T00:00:00.000Z",
    source: {
      id: "srcm-x",
      sourceRecordId: "src-matvaretabellen",
      sourceType: "database",
      title: "Matvaretabellen",
      retrievedAt: "2026-06-29T00:00:00.000Z",
      retrievalMethod: "api",
      reliabilityTier: "high",
    },
  } as unknown as EvidenceItem;
}

describe("IngredientDataBorrow (skjema)", () => {
  it("godtar et lån med både nærings- og tetthetsutlåner", () => {
    expect(() =>
      IngredientDataBorrow.parse({
        ingredientId: "ing-limesaft",
        nutritionFromId: "ing-mvt-sitronsaft",
        densityFromId: "ing-mvt-sitronsaft",
        rationale: "Sitronsaft er nær identisk sitrusjuice.",
      }),
    ).not.toThrow();
  });

  it("godtar et lån med bare tetthet", () => {
    expect(() =>
      IngredientDataBorrow.parse({
        ingredientId: "ing-x",
        densityFromId: "ing-mvt-sitronsaft",
        rationale: "Kun tetthet mangler.",
      }),
    ).not.toThrow();
  });

  it("avviser et lån uten verken nærings- eller tetthetsutlåner", () => {
    expect(() =>
      IngredientDataBorrow.parse({ ingredientId: "ing-x", rationale: "Tomt lån." }),
    ).toThrow();
  });

  it("avviser selv-lån", () => {
    expect(() =>
      IngredientDataBorrow.parse({
        ingredientId: "ing-x",
        nutritionFromId: "ing-x",
        rationale: "Kan ikke låne fra seg selv.",
      }),
    ).toThrow();
  });
});

describe("expandIngredientDataBorrows", () => {
  const ctx: DataBorrowContext = {
    lenderEvidenceById: new Map([
      [
        "ing-mvt-sitronsaft",
        [
          healthEvidence("ev-s-kcal", "ing-mvt-sitronsaft", "kcal", 22),
          healthEvidence("ev-s-prot", "ing-mvt-sitronsaft", "g_protein", 0.4),
        ],
      ],
    ]),
    lenderDensityById: new Map([["ing-mvt-sitronsaft", 1.0]]),
    now: "2026-06-29T00:00:00.000Z",
  };

  it("genererer lånte næringsbevis (lavere confidence + «lånt»-merking) og lånt tetthet", () => {
    const result = expandIngredientDataBorrows(
      [
        IngredientDataBorrow.parse({
          ingredientId: "ing-limesaft",
          nutritionFromId: "ing-mvt-sitronsaft",
          densityFromId: "ing-mvt-sitronsaft",
          rationale: "Sitrusjuice-analog.",
        }),
      ],
      ctx,
    );
    const borrowed = result.borrowedEvidenceByIngredientId.get("ing-limesaft");
    expect(borrowed).toBeDefined();
    expect(borrowed!.length).toBe(2);
    // Bevisene er re-nøklet til låntakeren, har lavere confidence og «lånt» i notes.
    for (const ev of borrowed!) {
      expect(ev.subjectId).toBe("ing-limesaft");
      expect(ev.confidence).toBeLessThanOrEqual(0.4);
      expect(ev.notes ?? "").toContain("Lånt");
      // Kilden er bevart (sporbarhet).
      expect(ev.source.sourceRecordId).toBe("src-matvaretabellen");
    }
    const density = result.borrowedDensityByIngredientId.get("ing-limesaft");
    expect(density).toEqual({ value: 1.0, fromId: "ing-mvt-sitronsaft" });
  });

  it("hopper trygt over lån der utlåneren mangler data", () => {
    const result = expandIngredientDataBorrows(
      [
        IngredientDataBorrow.parse({
          ingredientId: "ing-ukjent",
          nutritionFromId: "ing-finnes-ikke",
          densityFromId: "ing-finnes-ikke",
          rationale: "Utlåner uten data.",
        }),
      ],
      ctx,
    );
    expect(result.borrowedEvidenceByIngredientId.size).toBe(0);
    expect(result.borrowedDensityByIngredientId.size).toBe(0);
  });
});

describe("dropBorrowsFromDeletedLenders (ADR 0174)", () => {
  const yoghurtBorrow = IngredientDataBorrow.parse({
    ingredientId: "ing-yoghurt",
    nutritionFromId: "ing-mvt-yoghurt",
    densityFromId: "ing-mvt-yoghurt",
    rationale: "Yoghurt naturell låner fra Yoghurt.",
  });
  const limeBorrow = IngredientDataBorrow.parse({
    ingredientId: "ing-limesaft",
    nutritionFromId: "ing-mvt-sitronsaft",
    densityFromId: "ing-mvt-sitronsaft",
    rationale: "Sitrusjuice-analog.",
  });

  it("uten slettede utlånere er alt uendret", () => {
    const kept = dropBorrowsFromDeletedLenders([yoghurtBorrow, limeBorrow], new Set());
    expect(kept).toEqual([yoghurtBorrow, limeBorrow]);
  });

  it("dropper HELE lånet når begge utlånerne (næring+tetthet) er slettet", () => {
    const kept = dropBorrowsFromDeletedLenders(
      [yoghurtBorrow, limeBorrow],
      new Set(["ing-mvt-yoghurt"]),
    );
    // ing-yoghurt lånte begge deler fra den slettede – står nå igjen med hull (ikke i listen).
    expect(kept).toEqual([limeBorrow]);
  });

  it("beskjærer bare den delen hvis kun én utlåner er slettet", () => {
    const splitBorrow = IngredientDataBorrow.parse({
      ingredientId: "ing-x",
      nutritionFromId: "ing-mvt-a",
      densityFromId: "ing-mvt-b",
      rationale: "Ulike utlånere for næring og tetthet.",
    });
    const kept = dropBorrowsFromDeletedLenders([splitBorrow], new Set(["ing-mvt-b"]));
    expect(kept).toHaveLength(1);
    const [pruned] = kept;
    expect(pruned).toBeDefined();
    expect(pruned?.nutritionFromId).toBe("ing-mvt-a");
    expect(pruned?.densityFromId).toBeUndefined();
    // Resultatet er fremdeles et gyldig lån (minst én utlåner igjen).
    expect(() => IngredientDataBorrow.parse(pruned)).not.toThrow();
  });
});

describe("spiselig andel følger næringslånet (#645)", () => {
  const borrowedFraction = (lenderFraction: number, nutritionMatch?: "same_food" | "proxy") =>
    expandIngredientDataBorrows(
      [
        {
          ingredientId: "ing-x",
          nutritionFromId: "ing-utlaner",
          ...(nutritionMatch ? { nutritionMatch } : {}),
          rationale: "Test.",
        },
      ],
      {
        lenderEvidenceById: new Map(),
        lenderDensityById: new Map(),
        lenderEdibleFractionById: new Map([["ing-utlaner", lenderFraction]]),
        now: "2026-12-26T00:00:00.000Z",
      },
    ).borrowedEdibleFractionByIngredientId.get("ing-x");

  it("samme matvare gir andelen uendret, også 100 %", () => {
    expect(borrowedFraction(0.93, "same_food")).toBe(0.93);
    expect(borrowedFraction(1, "same_food")).toBe(1);
  });

  it("en stedfortreder gir andelen, men 100 % regnes som ukjent", () => {
    expect(borrowedFraction(0.93, "proxy")).toBe(0.93);
    expect(borrowedFraction(0.93)).toBe(0.93);
    expect(borrowedFraction(1, "proxy")).toBeUndefined();
    expect(borrowedFraction(1)).toBeUndefined();
  });
});
