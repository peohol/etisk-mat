import { describe, expect, it } from "vitest";
import { EvidenceItem } from "@etisk-mat/domain";
import {
  animaliaHenWelfareEvidence,
  cattleWelfareEvidenceByIngredientId,
  NON_NORWEGIAN_DAIRY_IDS,
  pipelineWelfareEvidenceByIngredientId,
} from "./index";

// Kun norsk meieri-kontekst; parmesan (italiensk) er bevisst utelatt (Codex P2).
const DAIRY_IDS = ["ing-mvt-melk", "ing-mvt-smor", "ing-mvt-gulost"];
const WQ_UNITS = ["wq_behaviour", "wq_environment", "wq_feeding", "wq_health", "wq_slaughter"].sort();

describe("Melkeku-velferd (welfare-rubric-cattle@0.1.0, ADR 0075)", () => {
  it("dekker de fire meieri-ingrediensene med fem gyldige wq_*-bevis hver", () => {
    for (const id of DAIRY_IDS) {
      const evidence = cattleWelfareEvidenceByIngredientId.get(id) ?? [];
      expect(evidence).toHaveLength(5);
      for (const ev of evidence) {
        expect(() => EvidenceItem.parse(ev)).not.toThrow();
        expect(ev.dimension).toBe("welfare");
        expect(ev.valueBasis).toBe("absolute");
        expect(ev.subjectId).toBe(id);
        expect(ev.source.sourceRecordId).toBe("src-animalia-kjottets-tilstand");
        // Codex P2: melkeku-bevis må sitere storfe-seksjonen, ikke verpehøns-kapittelet.
        expect(ev.source.sourceVersion ?? "").toContain("storfe");
        expect(ev.source.sourceVersion ?? "").not.toContain("verpehøns");
        expect(ev.confidence).toBeGreaterThan(0);
        expect(ev.confidence).toBeLessThan(1);
      }
      expect(evidence.map((e) => e.valueUnit).sort()).toEqual(WQ_UNITS);
    }
  });

  it("er tilgjengelig for pipelinens skåringssteg (ing-mvt-*)", () => {
    for (const id of DAIRY_IDS) {
      expect(pipelineWelfareEvidenceByIngredientId.has(id)).toBe(true);
    }
  });

  it("kobler egg-velferd til pipeline-id-en (ing-mvt-egg) med riktig subjectId", () => {
    // Regresjon: egg-velferd fantes bare under «ing-egg» (eksempel-korpuset); pipelinen bruker
    // «ing-mvt-egg», så hver pipeline-importert eggerett fikk 0 i egg-velferd til dette ble fikset.
    const pipelineEgg = pipelineWelfareEvidenceByIngredientId.get("ing-mvt-egg") ?? [];
    expect(pipelineEgg).toHaveLength(5);
    for (const ev of pipelineEgg) {
      expect(ev.subjectId).toBe("ing-mvt-egg");
      expect(ev.dimension).toBe("welfare");
      expect(ev.valueBasis).toBe("absolute");
    }
    expect(pipelineEgg.map((e) => e.valueUnit).sort()).toEqual(WQ_UNITS);
    // Eksempel-korpuset beholder «ing-egg»-bindingen uendret.
    expect(animaliaHenWelfareEvidence.every((e) => e.subjectId === "ing-egg")).toBe(true);
  });

  it("mapper IKKE parmesan (italiensk – norske velferdsfakta gjelder ikke) (Codex P2)", () => {
    // Denylisten er forsvar i dybden: parmesan utelukkes selv om den skulle dukke opp i acquired.
    expect(NON_NORWEGIAN_DAIRY_IDS.has("ing-mvt-parmesan")).toBe(true);
    expect(cattleWelfareEvidenceByIngredientId.has("ing-mvt-parmesan")).toBe(false);
    expect(pipelineWelfareEvidenceByIngredientId.has("ing-mvt-parmesan")).toBe(false);
  });
});
