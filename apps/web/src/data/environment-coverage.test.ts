import { describe, expect, it } from "vitest";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import {
  isEnvironmentDocumentedHole,
  pipelineEnvironmentEvidenceByIngredientId,
} from "@etisk-mat/impact";
import { environmentScoreV1 } from "@etisk-mat/scoring";

/**
 * FREMTIDSVAKT (ADR 0107): hver Matvaretabellen-korpusingrediens skal få en REELL miljøskår – enten
 * fra hovedkilden Poore & Nemecek eller fra AGRIBALYSE-sekundærkilde-fallbacket – med mindre den er et
 * DOKUMENTERT miljø-hull (salt/krydder/urter/smør/vann; P&N har ingen forsvarlig kategori og AGRIBALYSE
 * gir bare spormengde-proxyer). Hvis en ny ingrediens legges til korpuset uten miljødata, feiler denne
 * testen og peker på fallback-arbeidsflyten (legg til i AGRIBALYSE_FALLBACK_SELECTION + kjør
 * extract-agribalyse-fallback.py), i stedet for at varen stille står uten skår.
 */
describe("miljøskår-dekning for hele korpuset (fremtidsvakt, ADR 0107)", () => {
  const corpus = matvaretabellenImport.ingredients;

  it("korpuset er ikke tomt", () => {
    expect(corpus.length).toBeGreaterThan(0);
  });

  it("hver ikke-hull-ingrediens får en miljøskår med faktisk bevis", () => {
    const uncovered: string[] = [];
    for (const ingredient of corpus) {
      if (isEnvironmentDocumentedHole(ingredient.canonicalName)) continue;
      const evidence = pipelineEnvironmentEvidenceByIngredientId.get(ingredient.id) ?? [];
      const score = environmentScoreV1(
        { ingredient, evidence: [...evidence] },
        { computedAt: "2026-06-10T00:00:00.000Z" },
      );
      if (score.explanation.evidenceIds.length === 0) {
        uncovered.push(`${ingredient.id} (${ingredient.canonicalName})`);
      }
    }
    expect(
      uncovered,
      `Disse korpus-ingrediensene mangler miljødata. Map dem til AGRIBALYSE-fallback ` +
        `(AGRIBALYSE_FALLBACK_SELECTION + extract-agribalyse-fallback.py) eller marker som dokumentert hull:\n` +
        uncovered.join("\n"),
    ).toEqual([]);
  });
});
