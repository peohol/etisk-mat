import { describe, expect, it } from "vitest";
import { OwnRecipeText, ownRecipeVersions, withStatedEstimate } from "./ownRecipeText";
import { withoutEstimatedPieceMass } from "./quantityCrossCheck";
import { RecipeIngredient } from "./recipe";

const originalText = [
  "Saus",
  "* Salt etter behov",
  "* 1 ts salt",
  "",
  "Montering",
  "1. Legg plater.",
];
const answer = (
  quote: string,
  ...changes: { line: string; under?: string; becomes: string[] }[]
) => ({
  statedOn: "2026-12-29",
  reference: "Svar i saken",
  quote,
  changes,
});
const versionsOf = (...answers: ReturnType<typeof answer>[]) =>
  ownRecipeVersions(OwnRecipeText.parse({ candidateId: "c1", originalText, answers }));

const SALT = answer("½ ts salt i den hvite sausen", {
  line: "* 1 ts salt",
  becomes: ["* 1/2 ts salt"],
});
const SHEETS = answer("jeg bruker 16 plater", {
  line: "Montering",
  becomes: ["Montering", "* 16 plater"],
});

describe("ownRecipeVersions", () => {
  it("retter en mengde kilden alt har, og setter inn en ny linje", () => {
    expect(versionsOf(SALT, SHEETS)).toEqual({
      versions: [
        "Saus\n* Salt etter behov\n* 1 ts salt\n\nMontering\n1. Legg plater.",
        "Saus\n* Salt etter behov\n* 1/2 ts salt\n\nMontering\n1. Legg plater.",
        "Saus\n* Salt etter behov\n* 1/2 ts salt\n\nMontering\n* 16 plater\n1. Legg plater.",
      ],
    });
  });

  it("lar et senere svar rette et tidligere", () => {
    const weighed = answer("300 g, merket som anslag", {
      line: "* 16 plater",
      becomes: ["* 16 plater (300 g, anslått vekt)"],
    });
    const result = versionsOf(SHEETS, weighed);
    expect("versions" in result && result.versions[2]).toContain(
      "* 16 plater (300 g, anslått vekt)",
    );
  });

  it("godtar ikke tall som ikke står i svaret eller i linjen", () => {
    const guessed = {
      ...SHEETS,
      changes: [{ line: "Montering", becomes: ["* 16 plater (320 g)"] }],
    };
    expect(versionsOf(guessed)).toEqual({ problems: [expect.stringContaining("320 g")] });
  });

  it("godtar ikke en linje som mangler eller står flere ganger", () => {
    const missing = answer("1 ts salt", { line: "* Pepper", becomes: ["* 1 ts salt"] });
    expect(versionsOf(missing)).toEqual({ problems: [expect.stringContaining("finnes ikke")] });
    const doubled = answer("1 ts salt", { line: "* Salt etter behov", becomes: ["* 1 ts salt"] });
    expect(versionsOf(doubled, SALT)).toEqual({
      problems: [expect.stringContaining("flere ganger")],
    });
  });
});

describe("den samme linjen i to deler (#985)", () => {
  const versions = (under?: string) =>
    ownRecipeVersions(
      OwnRecipeText.parse({
        candidateId: "c1",
        originalText: [
          "Rød saus",
          "",
          "* 1/2 ts salt",
          "1. Rør.",
          "Hvit saus",
          "* smør",
          "* 1/2 ts salt",
        ],
        answers: [
          answer("Ok, behold 1 ts salt i den hvite sausen.", {
            line: "* 1/2 ts salt",
            ...(under ? { under } : {}),
            becomes: ["* 1 ts salt"],
          }),
        ],
      }),
    );
  const textAfter = (under: string) => {
    const result = versions(under);
    return "versions" in result ? result.versions[1] : result.problems;
  };

  it("endrer bare linjen under overskriften svaret gjelder", () => {
    expect(textAfter("Hvit saus")).toBe(
      "Rød saus\n\n* 1/2 ts salt\n1. Rør.\nHvit saus\n* smør\n* 1 ts salt",
    );
    expect(textAfter("Rød saus")).toBe(
      "Rød saus\n\n* 1 ts salt\n1. Rør.\nHvit saus\n* smør\n* 1/2 ts salt",
    );
  });

  it("avviser linjen uten overskrift, og med en overskrift som ikke finnes", () => {
    expect(versions()).toEqual({ problems: [expect.stringContaining("flere ganger")] });
    expect(versions("Brun saus")).toEqual({ problems: [expect.stringContaining("finnes ikke")] });
  });
});

describe("withStatedEstimate", () => {
  const line = (source: string) =>
    withStatedEstimate(
      withoutEstimatedPieceMass(
        RecipeIngredient.parse({
          ingredientId: "ing-plater",
          displayQuantity: 16,
          displayUnit: "stk",
          canonicalQuantity: 300,
          canonicalUnit: "g",
          note: "etter formen",
          sourceLines: [source],
        }),
      ),
    );

  it("sier at vekten er anslått når kildelinjen sier det", () => {
    const marked = line("16 lasagneplater (300 g, anslått vekt)");
    expect(marked).toMatchObject({
      canonicalQuantity: 300,
      note: "anslått vekt, 300 g til sammen; etter formen",
    });
    expect(withStatedEstimate(marked)).toBe(marked);
  });

  it("merker ikke en vekt kilden oppgir, og beholder ingen vekt kilden mangler", () => {
    expect(line("16 lasagneplater (300 g)").note).toBe("etter formen");
    expect(line("16 lasagneplater")).toMatchObject({ note: "etter formen" });
    expect(line("16 lasagneplater").canonicalQuantity).toBeUndefined();
  });
});
