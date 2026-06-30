import { describe, expect, it } from "vitest";
import {
  isEnvironmentDocumentedHole,
  pipelineEnvironmentEvidenceByIngredientId,
} from "@etisk-mat/impact";
import { environmentScoreV1 } from "@etisk-mat/scoring";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { recipeViews } from "@/lib/recipe-data.fixtures";

/**
 * FREMTIDSVAKT (ADR 0107): hver Matvaretabellen-korpusingrediens som FAKTISK BRUKES i en publisert
 * oppskrift skal få en REELL miljøskår – enten fra hovedkilden Poore & Nemecek eller fra AGRIBALYSE-
 * sekundærkilde-fallbacket – med mindre den er et DOKUMENTERT miljø-hull (salt/krydder/urter/smør/
 * vann; ingen forsvarlig kilde). Avgrenset til publiserte oppskrifter (den brukervendte flaten, som
 * alt har passert fullstendighets-gaten): da fanger vi den reelle defekten («en vare i en oppskrift
 * mangler miljøskår») UTEN å blokkere den inkrementelle innhentingen, der en ny ingrediens kan ha
 * næring før miljø hentes i et eget steg. Bryter testen → map varen til AGRIBALYSE-fallback
 * (AGRIBALYSE_FALLBACK_SELECTION + extract-agribalyse-fallback.py) eller P&N.
 */
describe("miljøskår-dekning for publiserte oppskrifter (fremtidsvakt, ADR 0107)", () => {
  const corpusById = new Map(matvaretabellenImport.ingredients.map((i) => [i.id, i] as const));
  const usedIds = new Set<string>();
  for (const view of recipeViews) {
    for (const line of view.ingredients) usedIds.add(line.ingredientId);
  }

  it("det finnes publiserte oppskrifter med ingredienser", () => {
    expect(usedIds.size).toBeGreaterThan(0);
  });

  it("hver brukt, ikke-hull korpus-ingrediens får en miljøskår med faktisk bevis", () => {
    const uncovered: string[] = [];
    for (const id of usedIds) {
      const ingredient = corpusById.get(id);
      if (!ingredient) continue; // pipeline-utkast (f.eks. ing-vann) – ikke korpus, hopp over
      if (isEnvironmentDocumentedHole(ingredient.canonicalName)) continue;
      const evidence = pipelineEnvironmentEvidenceByIngredientId.get(id) ?? [];
      const score = environmentScoreV1(
        { ingredient, evidence: [...evidence] },
        { computedAt: "2026-06-10T00:00:00.000Z" },
      );
      if (score.explanation.evidenceIds.length === 0) {
        uncovered.push(`${id} (${ingredient.canonicalName})`);
      }
    }
    expect(
      uncovered,
      `Disse publiserte ingrediensene mangler miljødata. Map dem til AGRIBALYSE-fallback ` +
        `(AGRIBALYSE_FALLBACK_SELECTION + extract-agribalyse-fallback.py) eller P&N:\n${uncovered.join("\n")}`,
    ).toEqual([]);
  });

  it("avokado (den meldte saken) er dekket via AGRIBALYSE-fallback", () => {
    // Eksplisitt regresjonsanker for den opprinnelige feilrapporten.
    const avokado = corpusById.get("ing-mvt-avokado");
    expect(avokado, "avokado mangler i korpuset").toBeDefined();
    const evidence = pipelineEnvironmentEvidenceByIngredientId.get("ing-mvt-avokado") ?? [];
    const score = environmentScoreV1(
      { ingredient: avokado!, evidence: [...evidence] },
      { computedAt: "2026-06-10T00:00:00.000Z" },
    );
    expect(score.explanation.evidenceIds.length).toBeGreaterThan(0);
    expect(score.value).toBeGreaterThan(1);
  });
});
