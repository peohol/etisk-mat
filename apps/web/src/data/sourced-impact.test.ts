import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import { welfareScoreV1 } from "@etisk-mat/scoring";
import {
  agribalyseEcotoxEvidence,
  deduceBiodiversityEvidence,
  animaliaHenWelfareEvidence,
  exampleEnvironmentEvidenceByIngredientId,
  exampleSourcedEvidenceByIngredientId,
  fiskehelseWelfareEvidence,
  oppdrettslaksIngredient,
  pooreNemecekEnvironmentEvidence,
} from "./sourced-impact";
import { recipeViewBySlug } from "@/lib/recipe-data.fixtures";

const EGG_INGREDIENT = Ingredient.parse({
  id: "ing-egg",
  canonicalName: "Egg",
  slug: "egg-test",
  category: "egg",
  isExampleData: true,
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
});

describe("kildebelagt miljø-/velferdsimport (P&N + Fiskehelserapporten)", () => {
  it("alle miljøbevis er gyldige, peker på godkjent kilde og siterer datasettet", () => {
    expect(pooreNemecekEnvironmentEvidence.length).toBeGreaterThan(0);
    for (const ev of pooreNemecekEnvironmentEvidence) {
      expect(() => EvidenceItem.parse(ev)).not.toThrow();
      expect(ev.dimension).toBe("environment");
      expect(ev.valueBasis).toBe("per_kg");
      expect(["kg_co2e", "m2_land", "g_so2e", "g_po4e", "l_water_scarcity"]).toContain(
        ev.valueUnit,
      );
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
      expect(ev.notes ?? "").toContain("welfare-rubric@0.1.0");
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

  it("egg-velferdsbevis (Animalia) er gyldige wq_*-delvurderinger med forbehold", () => {
    expect(animaliaHenWelfareEvidence.length).toBe(5);
    for (const ev of animaliaHenWelfareEvidence) {
      expect(() => EvidenceItem.parse(ev)).not.toThrow();
      expect(ev.dimension).toBe("welfare");
      expect(ev.valueBasis).toBe("absolute");
      expect(ev.valueUnit?.startsWith("wq_")).toBe(true);
      expect(ev.subjectId).toBe("ing-egg");
      expect(ev.source.sourceRecordId).toBe("src-animalia-kjottets-tilstand");
      expect(ev.notes ?? "").toContain("welfare-rubric-hen@0.1.0");
    }
  });

  it("welfare@1.0.0 for egg gir en reell skår fra Animalia-bevisene", () => {
    const result = welfareScoreV1(
      { ingredient: EGG_INGREDIENT, evidence: animaliaHenWelfareEvidence },
      { computedAt: "2026-06-10T00:00:00.000Z" },
    );
    expect(result.applicable).toBe(true);
    if (!result.applicable) return;
    expect(result.score.value).toBeGreaterThan(1);
    expect(result.score.confidence).toBeGreaterThan(0);
    expect(result.score.explanation.evidenceIds.length).toBe(5);
  });

  it("AGRIBALYSE-økotoksisitetsbevis er gyldige (ctue_ecotox) og peker på godkjent kilde", () => {
    expect(agribalyseEcotoxEvidence.length).toBeGreaterThan(0);
    for (const ev of agribalyseEcotoxEvidence) {
      expect(() => EvidenceItem.parse(ev)).not.toThrow();
      expect(ev.dimension).toBe("environment");
      expect(ev.valueBasis).toBe("per_kg");
      expect(ev.valueUnit).toBe("ctue_ecotox");
      expect(ev.source.sourceRecordId).toBe("src-agribalyse");
      expect(ev.source.sourceVersion ?? "").toContain("AGRIBALYSE v3.2");
    }
  });

  it("DeDuCE-biodiversitetsbevis er gyldige (biodiversity_risk, absolute) og peker på godkjent kilde", () => {
    expect(deduceBiodiversityEvidence.length).toBeGreaterThan(0);
    for (const ev of deduceBiodiversityEvidence) {
      expect(() => EvidenceItem.parse(ev)).not.toThrow();
      expect(ev.dimension).toBe("environment");
      expect(ev.valueBasis).toBe("absolute");
      expect(ev.valueUnit).toBe("biodiversity_risk");
      expect(ev.value).toBeGreaterThanOrEqual(0);
      expect(ev.value).toBeLessThanOrEqual(100);
      // De fleste bygger på DeDuCE; noen få på arealbruksendring i en annen godkjent kilde (#805).
      expect(["src-deduce-deforestation", "src-poore-nemecek-2018", "src-agribalyse"]).toContain(
        ev.source.sourceRecordId,
      );
    }
  });

  it("egg har både miljø- og velferdsbevis i den samlede eksempel-bevismappen", () => {
    const eggEvidence = exampleSourcedEvidenceByIngredientId.get("ing-egg") ?? [];
    expect(eggEvidence.some((e) => e.dimension === "environment")).toBe(true);
    expect(eggEvidence.some((e) => e.dimension === "welfare")).toBe(true);
  });

  it("eksempel-miljøbevisene er gyldige og peker på den godkjente kilden", () => {
    expect(exampleEnvironmentEvidenceByIngredientId.size).toBeGreaterThan(0);
    for (const [, evidence] of exampleEnvironmentEvidenceByIngredientId) {
      for (const ev of evidence) {
        expect(() => EvidenceItem.parse(ev)).not.toThrow();
        expect(ev.dimension).toBe("environment");
        expect(ev.source.sourceRecordId).toBe("src-poore-nemecek-2018");
      }
    }
  });

  it("den publiserte pipeline-oppskriften får reell miljøskår med Poore & Nemecek-attribution", () => {
    // Eksempel-oppskriftene er fjernet fra visningen (ADR 0070/0071); vi sjekker den publiserte retten.
    const view = recipeViewBySlug("rod-linsegryte-med-gulrot");
    expect(view, "mangler den publiserte oppskriften").toBeDefined();
    const env = view!.scores.find((s) => s.dimension === "environment");
    expect(env, "mangler miljøskår").toBeDefined();
    expect(env!.formulaVersion).toBe("environment-recipe@1.1.0");
    expect(view!.environmentSources.some((s) => (s.title ?? "").includes("Poore & Nemecek"))).toBe(
      true,
    );
    // AGRIBALYSE-økotoksisitet er med i miljøskåren → må krediteres (Etalab-attribusjon).
    expect(view!.environmentSources.some((s) => (s.title ?? "").includes("AGRIBALYSE"))).toBe(true);
  });

  it("den publiserte pipeline-oppskriften viser faktabaserte nærings- og miljøtall per porsjon", () => {
    const view = recipeViewBySlug("rod-linsegryte-med-gulrot");
    expect(view, "mangler den publiserte oppskriften").toBeDefined();
    // Nærings- og miljøkortene skal vise tall (ikke «mangler») når vi har kildebelagt data.
    expect(view!.nutritionRows, "mangler næringsrader").toBeTruthy();
    expect(view!.nutritionRows!.length).toBeGreaterThan(0);
    expect(view!.nutritionSources.map((source) => source.title)).toEqual(["Matvaretabellen"]);
    expect(view!.environmentRows, "mangler miljørader").toBeTruthy();
    expect(view!.environmentRows!.length).toBeGreaterThan(0);
  });
});
