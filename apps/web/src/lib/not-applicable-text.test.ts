import { describe, expect, it } from "vitest";
import { GapNotApplicableReason, IngredientGapDimension } from "@etisk-mat/domain";
import { notApplicableText } from "./not-applicable-text";

describe("notApplicableText (#1057)", () => {
  it("sier hvorfor med egen tekst for hver grunn", () => {
    expect(notApplicableText("environment", "negligible")).toBe(
      "Brukes i så små mengder at det ikke påvirker miljøtallet.",
    );
    expect(notApplicableText("price", "not_relevant")).toBe(
      "Vi regner ikke med pris for denne ingrediensen.",
    );
  });

  it("har ulik tekst for alle områder og grunner, og aldri et tall", () => {
    const texts = IngredientGapDimension.options.flatMap((dimension) =>
      GapNotApplicableReason.options.map((reason) => notApplicableText(dimension, reason)),
    );
    expect(new Set(texts).size).toBe(texts.length);
    for (const text of texts) expect(text).not.toMatch(/\d/);
  });
});
