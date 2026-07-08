import { describe, expect, it } from "vitest";
import { pipelineEnvironmentEvidenceByIngredientId } from "./index";

/**
 * Rødløk (ing-rodlok, ADR 0130) er en egen kanonisk ingrediens som deler løks (ing-mvt-lok) miljøprofil:
 * samme P&N-produkt («Onions & Leeks»), samme AGRIBALYSE-økotoks og samme biodiversitetsrisiko. Denne
 * testen vokter at pipeline-miljøkartet gir rødløk NØYAKTIG samme miljøbevis som løk (verdi + enhet +
 * confidence per dimensjon), slik at en oppskrift skårer likt uansett hvilken av dem som brukes.
 *
 * Vokter to ting samtidig: (1) `ing-rodlok` er hvitelistet gjennom `ing-mvt-`-porten
 * (`PIPELINE_NON_MVT_ENV_IDS`), og (2) P&N-/økotoks-/bio-registreringene speiler løk.
 */
describe("rødløk miljøparitet med løk (ADR 0130)", () => {
  const norm = (
    evidence: readonly { valueUnit?: string; value?: number; confidence: number }[],
  ) =>
    evidence
      .map((e) => `${e.valueUnit ?? ""}:${e.value ?? ""}:${e.confidence}`)
      .sort()
      .join("|");

  it("gir rødløk samme miljøbevis (verdi/enhet/confidence) som løk", () => {
    const lok = pipelineEnvironmentEvidenceByIngredientId.get("ing-mvt-lok");
    const rodlok = pipelineEnvironmentEvidenceByIngredientId.get("ing-rodlok");
    expect(lok).toBeDefined();
    expect(rodlok).toBeDefined();
    // Løk har alle sju miljøbevisene (fem P&N + økotoks + biodiversitet) – rødløk skal ha de samme.
    expect(rodlok!.length).toBe(lok!.length);
    expect(norm(rodlok!)).toBe(norm(lok!));
  });
});
