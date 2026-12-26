import { describe, expect, it } from "vitest";
import {
  evaluatePublication,
  MIN_PUBLISH_CONFIDENCE,
  PublicationDecision,
  type PublicationGateInput,
} from "./publicationGate";

/** Et grunnlag som oppfyller alle krav (publish). */
const okInput: PublicationGateInput = {
  hasSource: true,
  isExampleData: false,
  confidence: 0.8,
  skepticStatus: "pass",
  skepticPublishBlockers: 0,
  hasShortExplanation: true,
  hasTechnicalExplanation: true,
};

describe("evaluatePublication", () => {
  it("publiserer når alle krav er oppfylt", () => {
    const d = evaluatePublication(okInput);
    expect(d.status).toBe("publish");
    expect(d.blockers).toEqual([]);
  });

  it("holder tilbake uten kilde", () => {
    const d = evaluatePublication({ ...okInput, hasSource: false });
    expect(d.status).toBe("hold");
    expect(d.blockers.some((b) => b.includes("kilde"))).toBe(true);
  });

  it("holder tilbake en oppskrift uten serveringsrolle (#825)", () => {
    const d = evaluatePublication({ ...okInput, hasServingRole: false });
    expect(d).toMatchObject({ status: "hold", blockers: ["Mangler serveringsrolle."] });
    expect(evaluatePublication({ ...okInput, hasServingRole: true }).status).toBe("publish");
  });

  it("holder tilbake eksempeldata", () => {
    const d = evaluatePublication({ ...okInput, isExampleData: true });
    expect(d.status).toBe("hold");
  });

  it("holder tilbake under confidence-terskelen", () => {
    const d = evaluatePublication({ ...okInput, confidence: MIN_PUBLISH_CONFIDENCE - 0.01 });
    expect(d.status).toBe("hold");
  });

  it("holder tilbake ved skeptiker-fail og åpne blokkere", () => {
    const d = evaluatePublication({
      ...okInput,
      skepticStatus: "fail",
      skepticPublishBlockers: 2,
    });
    expect(d.status).toBe("hold");
    expect(d.blockers.length).toBeGreaterThanOrEqual(2);
  });

  it("samler alle blokkere, ikke bare den første", () => {
    const d = evaluatePublication({
      hasSource: false,
      isExampleData: true,
      confidence: 0.1,
      hasShortExplanation: false,
      hasTechnicalExplanation: false,
    });
    expect(d.status).toBe("hold");
    expect(d.blockers.length).toBeGreaterThanOrEqual(5);
  });

  it("noterer manglende skeptiker-gjennomgang uten å blokkere på det alene", () => {
    const d = evaluatePublication({
      hasSource: true,
      isExampleData: false,
      confidence: 0.9,
      hasShortExplanation: true,
      hasTechnicalExplanation: true,
    });
    expect(d.status).toBe("publish");
    expect(d.notes.some((n) => n.includes("skeptiker"))).toBe(true);
  });

  it("feiler trygt (hold) på ugyldig confidence (NaN / prosent-skala)", () => {
    const nan = evaluatePublication({ ...okInput, confidence: Number.NaN });
    expect(nan.status).toBe("hold");
    expect(nan.blockers.some((b) => b.includes("Ugyldig confidence"))).toBe(true);

    const percent = evaluatePublication({ ...okInput, confidence: 80 });
    expect(percent.status).toBe("hold");
    expect(percent.blockers.some((b) => b.includes("Ugyldig confidence"))).toBe(true);
  });

  it("faller tilbake til standardterskel ved ugyldig minConfidence", () => {
    const d = evaluatePublication({ ...okInput, minConfidence: 80 });
    // confidence 0.8 >= standardterskel → fortsatt publish, men med en note.
    expect(d.status).toBe("publish");
    expect(d.notes.some((n) => n.includes("minConfidence"))).toBe(true);
  });

  it("returnerer en gyldig PublicationDecision", () => {
    const d = evaluatePublication(okInput);
    expect(PublicationDecision.safeParse(d).success).toBe(true);
  });

  // ADR 0093/0094: confidence-gulvet kan slås av for oppskrifter.
  it("publiserer ved lav confidence når gulvet er av, og noterer det (ADR 0094)", () => {
    const d = evaluatePublication({
      ...okInput,
      confidence: MIN_PUBLISH_CONFIDENCE - 0.2,
      enforceConfidenceFloor: false,
    });
    expect(d.status).toBe("publish");
    expect(d.blockers).toEqual([]);
    expect(d.notes.some((n) => n.includes("Lav samlet confidence"))).toBe(true);
  });

  it("blokkerer fortsatt på UGYLDIG confidence selv med gulvet av (det er en bug, ikke tynt grunnlag)", () => {
    const d = evaluatePublication({
      ...okInput,
      confidence: Number.NaN,
      enforceConfidenceFloor: false,
    });
    expect(d.status).toBe("hold");
    expect(d.blockers.some((b) => b.includes("Ugyldig confidence"))).toBe(true);
  });

  it("holder tilbake når ingen skår ble beregnet, selv med høy confidence og gulvet av (ADR 0094)", () => {
    const d = evaluatePublication({
      ...okInput,
      confidence: 0.9,
      enforceConfidenceFloor: false,
      hasComputedScore: false,
    });
    expect(d.status).toBe("hold");
    expect(d.blockers.some((b) => b.includes("Ingen skår"))).toBe(true);
  });

  it("deterministiske blockers (review-issues) holder tilbake selv når alt annet er OK (ADR 0102/0103)", () => {
    const d = evaluatePublication({
      ...okInput,
      enforceConfidenceFloor: false,
      deterministicBlockers: ["Valgfri ingrediens (linje 2)", "Mengde i fritekstnotat (linje 3)"],
    });
    expect(d.status).toBe("hold");
    expect(d.blockers).toEqual(
      expect.arrayContaining(["Valgfri ingrediens (linje 2)", "Mengde i fritekstnotat (linje 3)"]),
    );
  });
});
