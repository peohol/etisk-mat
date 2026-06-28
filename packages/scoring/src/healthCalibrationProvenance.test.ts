import { describe, expect, it } from "vitest";
import {
  HEALTH_CALIBRATION_ANCHORS,
  HEALTH_CALIBRATION_LIVE,
  HEALTH_CALIBRATION_FORMULA_VERSION,
  HEALTH_CALIBRATION_PROVENANCE_VERSION,
  HEALTH_MICRONUTRIENT_CALIBRATION,
  calibrationSourceRecordIds,
  helsedirAnchoredCalibration,
  type CalibrationLiveKey,
} from "./healthCalibrationProvenance";
import { FORMULA_VERSIONS } from "./versions";

describe("health-kalibrerings-provenans (health@1.2.1)", () => {
  it("er versjonert og gjelder den aktive helse-formelen", () => {
    expect(HEALTH_CALIBRATION_PROVENANCE_VERSION).toMatch(
      /^health-calibration-provenance@\d+\.\d+\.\d+$/,
    );
    expect(HEALTH_CALIBRATION_FORMULA_VERSION).toBe(FORMULA_VERSIONS.healthV2);
  });

  it("DRIFT-SIKKER: hvert anker dokumenterer nøyaktig den levende terskelkonstanten i koden", () => {
    for (const anchor of HEALTH_CALIBRATION_ANCHORS) {
      expect(anchor.threshold).toBe(HEALTH_CALIBRATION_LIVE[anchor.liveKey]);
    }
  });

  it("dekker ALLE de levende kalibrerte tersklene (ingen umappet konstant)", () => {
    const liveKeys = Object.keys(HEALTH_CALIBRATION_LIVE) as CalibrationLiveKey[];
    const anchoredKeys = HEALTH_CALIBRATION_ANCHORS.map((a) => a.liveKey);
    // Hver konstant mappes av nøyaktig ett anker.
    expect([...anchoredKeys].sort()).toEqual([...liveKeys].sort());
    expect(new Set(anchoredKeys).size).toBe(anchoredKeys.length);
  });

  it("hvert anker har enten en kilderegister-id ELLER en ekstern referanse (aldri ukildebelagt)", () => {
    for (const anchor of HEALTH_CALIBRATION_ANCHORS) {
      const hasSource =
        anchor.sourceRecordId !== undefined || anchor.externalReference !== undefined;
      expect(hasSource).toBe(true);
      expect(anchor.component.length).toBeGreaterThan(0);
      expect(anchor.sourceLabel.length).toBeGreaterThan(0);
    }
  });

  it("salt-per-porsjon er forankret i Helsedirektoratets kostråd (sporbar til Helsedir-snapshotet)", () => {
    const helsedir = helsedirAnchoredCalibration();
    const saltServing = helsedir.find((a) => a.liveKey === "saltServingPenaltyPerG");
    expect(saltServing?.sourceRecordId).toBe("src-helsedir-kostrad");
  });

  it("mikronæringsreferansene er forankret i Helsedir/NNR 2023 og dekker flere stoffer", () => {
    expect(HEALTH_MICRONUTRIENT_CALIBRATION.nutrientCount).toBeGreaterThan(5);
    expect(HEALTH_MICRONUTRIENT_CALIBRATION.sourceRecordIds).toContain(
      "src-helsedir-referanseverdier",
    );
    expect(HEALTH_MICRONUTRIENT_CALIBRATION.sourceRecordIds).toContain("src-nnr-2023");
  });

  it("samler alle kilde-id-ene den viser til (Helsedir/NNR)", () => {
    const ids = calibrationSourceRecordIds();
    expect(ids).toContain("src-helsedir-kostrad");
    expect(ids).toContain("src-helsedir-referanseverdier");
    expect(ids).toContain("src-nnr-2023");
  });
});
