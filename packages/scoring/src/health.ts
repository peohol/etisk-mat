import type { Score } from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import { makeExampleScore } from "./internal";
import type { IngredientScoringInput } from "./types";

/**
 * TODO(health): Reell helseskår skal beregnes fra næringsinnhold (energi,
 * mettet fett, salt, tilsatt sukker, fiber m.m.) per 100 g hentet fra en
 * kildebelagt næringsdatabase, deretter vektet og normalisert. Ingen
 * helsepåstander uten EvidenceItem med kilde.
 *
 * v1: ignorerer input og returnerer en tydelig merket eksempel-skår.
 */
export function healthScore(input: IngredientScoringInput): Score {
  return makeExampleScore({
    subjectType: "ingredient",
    subjectId: input.ingredient.id,
    dimension: "health",
    value: 60,
    confidence: 0.1,
    formulaVersion: FORMULA_VERSIONS.health,
    summary: "Foreløpig eksempel-skår for helse.",
    caveats: ["Næringsdata og vekting er ikke implementert ennå."],
  });
}
