import { describe, expect, it } from "vitest";
import { EvidenceItem } from "@etisk-mat/domain";
import { welfareScoreV1 } from "@etisk-mat/scoring";
import {
  fiskehelseWelfareEvidence,
  oppdrettslaksIngredient,
  pooreNemecekEnvironmentEvidence,
} from "./sourced-impact";

describe("kildebelagt miljø-/velferdsimport (P&N + Fiskehelserapporten)", () => {
  it("alle miljøbevis er gyldige, peker på godkjent kilde og siterer datasettet", () => {
    expect(pooreNemecekEnvironmentEvidence.length).toBeGreaterThan(0);
    for (const ev of pooreNemecekEnvironmentEvidence) {
      expect(() => EvidenceItem.parse(ev)).not.toThrow();
      expect(ev.dimension).toBe("environment");
      expect(ev.valueBasis).toBe("per_kg");
      expect(["kg_co2e", "m2_land"]).toContain(ev.valueUnit);
      expect(ev.source.sourceRecordId).toBe("src-poore-nemecek-2018");
      // Verdiene er verifisert mot datasett S2; kilden siterer arket presist.
      expect(ev.source.sourceVersion ?? "").toContain("Results - Retail Weight");
    }
  });

  it("alle velferdsbevis er gyldige wq_*-delvurderinger fra godkjent kilde, med forbehold", () => {
    expect(fiskehelseWelfareEvidence.length).toBe(5);
    for (const ev of fiskehelseWelfareEvidence) {
      expect(() => EvidenceItem.parse(ev)).not.toThrow();
      expect(ev.dimension).toBe("welfare");
      expect(ev.valueBasis).toBe("absolute");
      expect(ev.valueUnit?.startsWith("wq_")).toBe(true);
      expect(ev.source.sourceRecordId).toBe("src-veterinaerinstituttet-fiskehelse");
      expect(ev.notes ?? "").toContain("Provisorisk");
    }
  });

  it("welfare@1.0.0 for oppdrettslaks gir en reell (ikke gulv-) skår fra de importerte bevisene", () => {
    const result = welfareScoreV1(
      { ingredient: oppdrettslaksIngredient, evidence: fiskehelseWelfareEvidence },
      { computedAt: "2026-06-10T00:00:00.000Z" },
    );
    expect(result.applicable).toBe(true);
    if (!result.applicable) return;
    // Alle fem delskårer dekket → full dekning, reell verdi, confidence > 0.
    expect(result.score.value).toBeGreaterThan(1);
    expect(result.score.confidence).toBeGreaterThan(0);
    expect(result.score.explanation.evidenceIds.length).toBe(5);
    // Konservativ modell: lav velferd (helse-delskår 25) trekker ned, men ikke under kritisk terskel.
    expect(result.score.value).toBeLessThan(60);
    expect(result.criticalFlags).toHaveLength(0);
  });
});
