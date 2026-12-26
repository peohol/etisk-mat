import { describe, expect, it } from "vitest";
import {
  isEnvironmentDocumentedHole,
  pipelineEnvironmentEvidenceByIngredientId,
} from "@etisk-mat/impact";
import { environmentScoreV1, hasClimateValue } from "@etisk-mat/scoring";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import type { EvidenceItem } from "@etisk-mat/domain";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { recipeViews } from "@/lib/recipe-data.fixtures";

/**
 * FREMTIDSVAKT (ADR 0107): hver Matvaretabellen-korpusingrediens som FAKTISK BRUKES i en publisert
 * oppskrift skal ha KLIMATALL (et avskogingsflagg alene er ikke nok, #750) – enten fra hovedkilden Poore & Nemecek eller fra AGRIBALYSE-
 * sekundærkilde-fallbacket – med mindre den er et DOKUMENTERT miljø-hull (salt/krydder/urter/
 * vann; ingen forsvarlig kilde). Avgrenset til publiserte oppskrifter (den brukervendte flaten, som
 * alt har passert fullstendighets-gaten): da fanger vi den reelle defekten («en vare i en oppskrift
 * mangler miljøskår») UTEN å blokkere den inkrementelle innhentingen, der en ny ingrediens kan ha
 * næring før miljø hentes i et eget steg. Bryter testen → map varen til AGRIBALYSE-fallback
 * (AGRIBALYSE_FALLBACK_SELECTION + extract-agribalyse-fallback.py) eller P&N, eller fyll hullet i agentkøen.
 *
 * Miljødata fra agentkøen (#683) ligger i databasen, som testen ikke leser. De teller når pipelinen alt har
 * brukt dem i en lagret miljøskår: id-en til klimabeviset slutter på ingrediensen den gjelder.
 */

/**
 * Kjente hull som ligger i agentkøen, og som leseren får beskjed om på oppskriftssiden. Smør (#750): ta det
 * ut når oppskriftene med smør er kjørt på nytt med klimatall.
 */
const KNOWN_GAPS_IN_QUEUE: ReadonlySet<string> = new Set(["ing-mvt-smor"]);

describe("miljøskår-dekning for publiserte oppskrifter (fremtidsvakt, ADR 0107)", () => {
  const corpusById = new Map(matvaretabellenImport.ingredients.map((i) => [i.id, i] as const));
  const usedIds = new Set<string>();
  for (const view of recipeViews) {
    for (const line of view.ingredients) usedIds.add(line.ingredientId);
  }

  it("det finnes publiserte oppskrifter med ingredienser", () => {
    expect(usedIds.size).toBeGreaterThan(0);
  });

  const storedEvidenceIds = loadFallbackRecipes().flatMap((recipe) =>
    recipe.scores
      .filter((score) => score.dimension === "environment")
      .flatMap((score) => score.explanation.evidenceIds),
  );

  /** Ingrediensene som verken får miljøskår fra koblingene i koden eller har bevis i en lagret skår. */
  function uncoveredIngredients(
    ids: Iterable<string>,
    evidenceById: ReadonlyMap<string, readonly EvidenceItem[]>,
    storedIds: readonly string[],
  ): string[] {
    return [...ids].flatMap((id) => {
      const ingredient = corpusById.get(id);
      // Pipeline-utkast (f.eks. ing-vann) er ikke i korpuset, og dokumenterte hull har ingen kilde.
      if (!ingredient || isEnvironmentDocumentedHole(ingredient.canonicalName)) return [];
      const covered =
        hasClimateValue([...(evidenceById.get(id) ?? [])], id) ||
        storedIds.some((evidenceId) => evidenceId.endsWith(`co2e-${id}`));
      return covered ? [] : [`${id} (${ingredient.canonicalName})`];
    });
  }

  it("hver brukt, ikke-hull korpus-ingrediens har klimatall", () => {
    const uncovered = uncoveredIngredients(
      [...usedIds].filter((id) => !KNOWN_GAPS_IN_QUEUE.has(id)),
      pipelineEnvironmentEvidenceByIngredientId,
      storedEvidenceIds,
    );
    expect(
      uncovered,
      `Disse publiserte ingrediensene mangler klimatall. Map dem til AGRIBALYSE-fallback ` +
        `(AGRIBALYSE_FALLBACK_SELECTION + extract-agribalyse-fallback.py) eller P&N, eller fyll ` +
        `hullet i agentkøen og kjør oppskriften på nytt:\n${uncovered.join("\n")}`,
    ).toEqual([]);
  });

  it("bevis fra agentkøen teller bare for ingrediensen de gjelder, og uten bevis stopper vakten", () => {
    const uncovered = (storedIds: string[]) =>
      uncoveredIngredients(["ing-mvt-honning"], new Map(), storedIds);
    expect(uncovered(["ev-agb-fb-co2e-ing-mvt-honning"])).toEqual([]);
    expect(uncovered([])).toEqual(["ing-mvt-honning (Honning)"]);
    expect(uncovered(["ev-pn-co2e-ing-mvt-tomat"])).toEqual(["ing-mvt-honning (Honning)"]);
  });

  it("et avskogingsflagg uten klimatall teller ikke som dekket (smør, #750)", () => {
    const uncovered = (storedIds: string[]) =>
      uncoveredIngredients(["ing-mvt-smor"], pipelineEnvironmentEvidenceByIngredientId, storedIds);
    expect(pipelineEnvironmentEvidenceByIngredientId.get("ing-mvt-smor")).toHaveLength(1);
    expect(uncovered(["ev-deduce-bio-ing-mvt-smor"])).toEqual(["ing-mvt-smor (Smør)"]);
    expect(uncovered(["ev-agb-fb-co2e-ing-mvt-smor"])).toEqual([]);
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
