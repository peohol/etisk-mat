import { describe, expect, it } from "vitest";
import type { EvidenceItem } from "./evidence";
import {
  IngredientDataBorrow,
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
