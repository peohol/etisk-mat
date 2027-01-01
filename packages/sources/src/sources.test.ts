import { describe, expect, it } from "vitest";
import { EvidenceItem, SourceRecord, type SourceDimension } from "@etisk-mat/domain";
import {
  assessEvidenceSourceApproval,
  calibrationSourceRecordIds,
  HEALTH_MICRONUTRIENT_CALIBRATION,
} from "@etisk-mat/scoring";
import {
  APPROVED_REAL_SOURCE_IDS,
  assessedSources,
  findSourceRecord,
  isApprovedForFullUse,
  isApprovedSourceUrl,
  sourceAssessments,
  sourceRecords,
} from "./index";

const TS = "2026-06-01T00:00:00.000Z";
const recordsById = new Map(sourceRecords.map((r) => [r.id, r] as const));

function rec(id: string): SourceRecord {
  const record = sourceRecords.find((r) => r.id === id);
  if (record === undefined) throw new Error(`Mangler kilde ${id}`);
  return record;
}

/** Et bevis hvis kilde peker på en gitt SourceRecord (for å teste publiserbarhetsgaten). */
function evidenceFrom(sourceRecordId: string): EvidenceItem {
  return EvidenceItem.parse({
    id: `ev-${sourceRecordId}`,
    claim: "fixture-bevis",
    source: {
      id: `meta-${sourceRecordId}`,
      sourceType: "database",
      title: "fixture",
      retrievedAt: TS,
      sourceRecordId,
    },
    confidence: 0.8,
    retrievedAt: TS,
  });
}

function publishable(
  sourceRecordId: string,
  requiredDimension: SourceDimension = "nutrition",
): boolean {
  return assessEvidenceSourceApproval({
    evidence: [evidenceFrom(sourceRecordId)],
    sourceRecordsById: recordsById,
    requiredDimension,
  }).publishable;
}

describe("kilde-fixtures validerer mot domeneskjemaet", () => {
  it("alle kilderegister-oppføringer er gyldige SourceRecord", () => {
    expect(sourceRecords.length).toBeGreaterThan(0);
    for (const record of sourceRecords) {
      expect(() => SourceRecord.parse(record)).not.toThrow();
    }
  });

  it("kun de menneskelig godkjente reelle kildene er approved; øvrige er fortsatt candidate", () => {
    const approved = new Set<string>(APPROVED_REAL_SOURCE_IDS);
    for (const { record, assessment } of assessedSources) {
      if (record.approvalStatus === "approved" && !assessment.testOnly) {
        // Reelle approved-kilder må stå på den eksplisitte, menneskelig besluttede listen.
        expect(approved.has(record.id)).toBe(true);
      }
      if (!assessment.testOnly && !approved.has(record.id)) {
        // Ikke-godkjente reelle kilder kan være candidate, restricted eller rejected – men aldri
        // approved, og aldri publiserbare for full bruk.
        expect(record.approvalStatus).not.toBe("approved");
        expect(isApprovedForFullUse(record)).toBe(false);
      }
    }
  });
});

describe("publiserbarhetsgaten på kilde-fixtures", () => {
  it("candidate-kilde gir ikke publishable (heller ikke for sin egen dimensjon)", () => {
    // src-openfoodfacts er fortsatt candidate – blokkeres uansett dimensjon.
    expect(publishable("src-openfoodfacts")).toBe(false);
    expect(publishable("src-openfoodfacts", "nutrition")).toBe(false);
  });

  it("restricted-kilde gir ikke publishable for full bruk", () => {
    expect(publishable("src-test-restricted")).toBe(false);
  });

  it("rejected-kilde gir ikke publishable", () => {
    expect(publishable("src-test-rejected")).toBe(false);
  });

  it("test-only approved-fixture kan passere (positiv case)", () => {
    expect(publishable("src-test-approved")).toBe(true);
    // ...men den er tydelig merket test-only og er ikke en reell kilde.
    const assessment = sourceAssessments.find((a) => a.sourceRecordId === "src-test-approved");
    expect(assessment?.testOnly).toBe(true);
  });
});

describe("admin-data er konsistent med domenemodellen", () => {
  it("hver vurdering peker på en kjent kilde, og hver kilde har én vurdering", () => {
    const ids = new Set(sourceRecords.map((r) => r.id));
    for (const assessment of sourceAssessments) {
      expect(ids.has(assessment.sourceRecordId)).toBe(true);
    }
    expect(assessedSources).toHaveLength(sourceRecords.length);
  });

  it("confidence ligger i [0, 1]", () => {
    for (const assessment of sourceAssessments) {
      expect(assessment.confidence).toBeGreaterThanOrEqual(0);
      expect(assessment.confidence).toBeLessThanOrEqual(1);
    }
  });

  it("Matvaretabellen er approved + full for nutrition og density (menneskelig beslutning), med protokoll", () => {
    const matvare = rec("src-matvaretabellen");
    expect(matvare.approvalStatus).toBe("approved");
    expect(matvare.allowedUse).toBe("full");
    expect(matvare.allowedForDimensions).toEqual(["nutrition", "density"]);
    expect(isApprovedForFullUse(matvare)).toBe(true);
    // Publiserbar for nutrition og density (primær tetthetskilde), men ikke for feil dimensjon.
    expect(publishable("src-matvaretabellen", "nutrition")).toBe(true);
    expect(publishable("src-matvaretabellen", "density")).toBe(true);
    expect(publishable("src-matvaretabellen", "environment")).toBe(false);
    const assessment = sourceAssessments.find((a) => a.sourceRecordId === "src-matvaretabellen");
    expect(assessment?.reviewDoc).toBe("docs/source-policy/reviews/matvaretabellen.md");
    expect(assessment?.whyNotApproved).toBeUndefined();
  });

  it("Wikibooks Cookbook er approved + full for recipe (første crawlekilde, ADR 0086)", () => {
    const wb = rec("src-wikibooks-cookbook");
    expect(wb.approvalStatus).toBe("approved");
    expect(wb.allowedUse).toBe("full");
    expect(wb.allowedForDimensions).toEqual(["recipe"]);
    expect(wb.license).toBeDefined();
    expect(isApprovedForFullUse(wb)).toBe(true);
    expect([...APPROVED_REAL_SOURCE_IDS]).toContain("src-wikibooks-cookbook");
    // Import-gaten krever «manual» (fil-innboksen); crawleren henter via «api».
    expect(wb.retrievalMethodsAllowed).toContain("manual");
    expect(wb.retrievalMethodsAllowed).toContain("api");
    // Publiserbar for recipe, men ikke for faktadimensjoner.
    expect(publishable("src-wikibooks-cookbook", "recipe")).toBe(true);
    expect(publishable("src-wikibooks-cookbook", "nutrition")).toBe(false);
    const assessment = sourceAssessments.find((a) => a.sourceRecordId === "src-wikibooks-cookbook");
    expect(assessment?.reviewDoc).toBe("docs/source-policy/reviews/wikibooks-cookbook.md");
    expect(assessment?.whyNotApproved).toBeUndefined();
  });

  it("Poore & Nemecek er approved + full for environment (og ikke for andre dimensjoner)", () => {
    const pn = rec("src-poore-nemecek-2018");
    expect(pn.approvalStatus).toBe("approved");
    expect(pn.allowedUse).toBe("full");
    expect(pn.allowedForDimensions).toEqual(["environment"]);
    expect(publishable("src-poore-nemecek-2018", "environment")).toBe(true);
    expect(publishable("src-poore-nemecek-2018", "nutrition")).toBe(false);
    expect(pn.license).toBeDefined();
    expect(
      sourceAssessments.find((a) => a.sourceRecordId === "src-poore-nemecek-2018")?.reviewDoc,
    ).toBe("docs/source-policy/reviews/poore-nemecek-2018.md");
  });

  it("Veterinærinstituttet er approved + full for animal_welfare (og ikke for andre)", () => {
    const vi = rec("src-veterinaerinstituttet-fiskehelse");
    expect(vi.approvalStatus).toBe("approved");
    expect(vi.allowedUse).toBe("full");
    expect(vi.allowedForDimensions).toEqual(["animal_welfare"]);
    expect(publishable("src-veterinaerinstituttet-fiskehelse", "animal_welfare")).toBe(true);
    expect(publishable("src-veterinaerinstituttet-fiskehelse", "environment")).toBe(false);
  });

  it("Animalia er approved + full for animal_welfare (landdyr-velferd)", () => {
    const a = rec("src-animalia-kjottets-tilstand");
    expect(a.approvalStatus).toBe("approved");
    expect(a.allowedUse).toBe("full");
    expect(a.allowedForDimensions).toEqual(["animal_welfare"]);
    expect(publishable("src-animalia-kjottets-tilstand", "animal_welfare")).toBe(true);
    expect(publishable("src-animalia-kjottets-tilstand", "nutrition")).toBe(false);
  });

  it("Mattilsynet (åpne data + dyrevelferd, sammenslått) er approved + full for animal_welfare", () => {
    const m = rec("src-mattilsynet-opendata");
    expect(m.approvalStatus).toBe("approved");
    expect(m.allowedUse).toBe("full");
    expect(m.allowedForDimensions).toEqual(["animal_welfare"]);
    expect(m.license).toBeDefined();
    expect(publishable("src-mattilsynet-opendata", "animal_welfare")).toBe(true);
    expect(publishable("src-mattilsynet-opendata", "nutrition")).toBe(false);
    // Den gamle frittstående «Mattilsynet – Dyrevelferd»-kilden er slått sammen inn i denne.
    expect(sourceRecords.find((r) => r.id === "src-mattilsynet-dyrevelferd")).toBeUndefined();
    expect(
      sourceAssessments.find((a) => a.sourceRecordId === "src-mattilsynet-dyrevelferd"),
    ).toBeUndefined();
    const assessment = sourceAssessments.find(
      (a) => a.sourceRecordId === "src-mattilsynet-opendata",
    );
    expect(assessment?.reviewDoc).toBe("docs/source-policy/reviews/mattilsynet.md");
    expect(assessment?.whyNotApproved).toBeUndefined();
  });

  it("Helsedir/Miljødir klima-kostråd er approved + full for environment", () => {
    const klima = rec("src-klima-kostrad");
    expect(klima.approvalStatus).toBe("approved");
    expect(klima.allowedUse).toBe("full");
    expect(klima.allowedForDimensions).toEqual(["environment"]);
    expect(klima.license).toBeDefined();
    expect(publishable("src-klima-kostrad", "environment")).toBe(true);
    expect(publishable("src-klima-kostrad", "nutrition")).toBe(false);
    const assessment = sourceAssessments.find((a) => a.sourceRecordId === "src-klima-kostrad");
    expect(assessment?.reviewDoc).toBe("docs/source-policy/reviews/klima-kostrad.md");
    expect(assessment?.whyNotApproved).toBeUndefined();
  });

  it("nye åpne kilder er publiserbare for sin dimensjon (AGRIBALYSE/DeDuCE/Fineli/NNR)", () => {
    expect(publishable("src-agribalyse", "environment")).toBe(true);
    expect(publishable("src-deduce-deforestation", "environment")).toBe(true);
    expect(publishable("src-fineli", "nutrition")).toBe(true);
    expect(publishable("src-nnr-2023", "scoring_methodology")).toBe(true);
    // ...men avgrenset: ikke publiserbar for feil dimensjon.
    expect(publishable("src-fineli", "environment")).toBe(false);
  });

  it.each(["src-meld-st-8-dyrevelferd", "src-havforskningsinstituttet-dyrevelferd"])(
    "%s er bare godkjent for dyrevelferd (#1013)",
    (id) => {
      expect([...APPROVED_REAL_SOURCE_IDS]).toContain(id);
      expect(publishable(id, "animal_welfare")).toBe(true);
      expect(publishable(id, "environment")).toBe(false);
    },
  );

  it("USDA FoodData Central er bare godkjent for næring og vekt (#941, ADR 20261231-d6v7)", () => {
    expect([...APPROVED_REAL_SOURCE_IDS]).toContain("src-usda-fooddata-central");
    expect(publishable("src-usda-fooddata-central", "nutrition")).toBe(true);
    expect(publishable("src-usda-fooddata-central", "density")).toBe(true);
    expect(publishable("src-usda-fooddata-central", "environment")).toBe(false);
  });

  it("Helsedirektoratet er approved + full for scoring_methodology (kostråd/referanseverdier), ikke nutrition", () => {
    const hdir = rec("src-helsedir-kostrad");
    expect(hdir.approvalStatus).toBe("approved");
    expect(hdir.allowedUse).toBe("full");
    expect(hdir.allowedForDimensions).toEqual(["scoring_methodology"]);
    expect(hdir.license).toBeDefined();
    expect(publishable("src-helsedir-kostrad", "scoring_methodology")).toBe(true);
    expect(publishable("src-helsedir-kostrad", "nutrition")).toBe(false);
    const assessment = sourceAssessments.find((a) => a.sourceRecordId === "src-helsedir-kostrad");
    expect(assessment?.reviewDoc).toBe("docs/source-policy/reviews/helsedirektoratet.md");
    expect(assessment?.whyNotApproved).toBeUndefined();
  });

  it("Helsedirektoratets referanseverdier er approved + full for nutrition (% av anbefalt daglig inntak, ADR 0102)", () => {
    const ref = rec("src-helsedir-referanseverdier");
    expect(ref.approvalStatus).toBe("approved");
    expect(ref.allowedUse).toBe("full");
    expect(ref.allowedForDimensions).toEqual(["nutrition"]);
    expect(ref.license).toBeDefined();
    expect(isApprovedForFullUse(ref)).toBe(true);
    // approved → står på den eksplisitte, menneskelig besluttede listen.
    expect([...APPROVED_REAL_SOURCE_IDS]).toContain("src-helsedir-referanseverdier");
    // Publiserbar for nutrition (referanseverdier vises i næringspanelet), men ikke for feil dimensjon.
    expect(publishable("src-helsedir-referanseverdier", "nutrition")).toBe(true);
    expect(publishable("src-helsedir-referanseverdier", "scoring_methodology")).toBe(false);
    expect(
      sourceAssessments.find((a) => a.sourceRecordId === "src-helsedir-referanseverdier")
        ?.whyNotApproved,
    ).toBeUndefined();
  });

  it("SSB er approved + full for price (og ikke for andre dimensjoner)", () => {
    const ssb = rec("src-ssb");
    expect(ssb.approvalStatus).toBe("approved");
    expect(ssb.allowedUse).toBe("full");
    expect(ssb.allowedForDimensions).toEqual(["price"]);
    expect(publishable("src-ssb", "price")).toBe(true);
    expect(publishable("src-ssb", "nutrition")).toBe(false);
    const assessment = sourceAssessments.find((a) => a.sourceRecordId === "src-ssb");
    expect(assessment?.reviewDoc).toBe("docs/source-policy/reviews/ssb.md");
    expect(assessment?.whyNotApproved).toBeUndefined();
  });

  it("Kassalapp er approved + full for price (ikke-kommersielt prosjekt)", () => {
    const k = rec("src-kassalapp");
    expect(k.approvalStatus).toBe("approved");
    expect(k.allowedUse).toBe("full");
    expect(k.allowedForDimensions).toEqual(["price"]);
    expect(k.license).toBeDefined();
    expect(isApprovedForFullUse(k)).toBe(true);
    // approved → står på den eksplisitte, menneskelig besluttede listen.
    expect([...APPROVED_REAL_SOURCE_IDS]).toContain("src-kassalapp");
    // Publiserbar for price (det ikke-kommersielle prosjektet), men ikke for feil dimensjon.
    expect(publishable("src-kassalapp", "price")).toBe(true);
    expect(publishable("src-kassalapp", "nutrition")).toBe(false);
    const assessment = sourceAssessments.find((a) => a.sourceRecordId === "src-kassalapp");
    expect(assessment?.reviewDoc).toBe("docs/source-policy/reviews/kassalapp.md");
  });

  it("FAO/INFOODS Density Database er approved + full for density (vekt-volum-omregning)", () => {
    const fao = rec("src-fao-infoods-density");
    expect(fao.approvalStatus).toBe("approved");
    expect(fao.allowedUse).toBe("full");
    expect(fao.allowedForDimensions).toEqual(["density"]);
    expect(fao.license).toBeDefined();
    expect(isApprovedForFullUse(fao)).toBe(true);
    expect([...APPROVED_REAL_SOURCE_IDS]).toContain("src-fao-infoods-density");
    // Publiserbar for density, men ikke for feil dimensjon.
    expect(publishable("src-fao-infoods-density", "density")).toBe(true);
    expect(publishable("src-fao-infoods-density", "nutrition")).toBe(false);
    const assessment = sourceAssessments.find(
      (a) => a.sourceRecordId === "src-fao-infoods-density",
    );
    expect(assessment?.reviewDoc).toBe("docs/source-policy/reviews/fao-infoods-density.md");
    expect(assessment?.whyNotApproved).toBeUndefined();
  });

  it("Angor 2023 (falafel) er approved + full bare for density (oljeopptak ved frityr)", () => {
    const angor = rec("src-angor-2023-falafel");
    expect(angor.approvalStatus).toBe("approved");
    expect(isApprovedForFullUse(angor)).toBe(true);
    expect([...APPROVED_REAL_SOURCE_IDS]).toContain("src-angor-2023-falafel");
    expect(publishable("src-angor-2023-falafel", "density")).toBe(true);
    expect(publishable("src-angor-2023-falafel", "nutrition")).toBe(false);
    const assessment = sourceAssessments.find((a) => a.sourceRecordId === "src-angor-2023-falafel");
    expect(assessment?.reviewDoc).toBe("docs/source-policy/reviews/angor-2023-falafel.md");
  });

  it("USDA-standarden for oliven er approved + full bare for density (ADR 0191)", () => {
    const usda = rec("src-usda-canned-ripe-olives");
    expect(isApprovedForFullUse(usda)).toBe(true);
    expect([...APPROVED_REAL_SOURCE_IDS]).toContain("src-usda-canned-ripe-olives");
    expect(publishable("src-usda-canned-ripe-olives", "density")).toBe(true);
    expect(publishable("src-usda-canned-ripe-olives", "price")).toBe(false);
    const assessment = sourceAssessments.find(
      (a) => a.sourceRecordId === "src-usda-canned-ripe-olives",
    );
    expect(assessment?.reviewDoc).toBe("docs/source-policy/reviews/usda-canned-ripe-olives.md");
  });

  it("kildene til holdbarhet er godkjent bare for shelf_life, og den eldre Mattilsynet-kilden er ikke utvidet", () => {
    const shelfLife = sourceRecords.filter(({ allowedForDimensions }) =>
      allowedForDimensions.includes("shelf_life"),
    );
    expect(shelfLife.map(({ id }) => id).sort()).toEqual([
      "src-clemson-hgic",
      "src-efsa-apnet-mat",
      "src-mattilsynet-holdbarhet",
      "src-matvett-brukopp",
      "src-ndsu-food-storage-guide",
      "src-pnw-storing-food",
    ]);
    for (const { id, allowedForDimensions } of shelfLife) {
      expect(allowedForDimensions).toEqual(["shelf_life"]);
      expect(publishable(id, "shelf_life")).toBe(true);
    }
  });

  it("GBD/IHME er approved + full for scoring_methodology (ikke-kommersielt prosjekt)", () => {
    const gbd = rec("src-gbd-ihme");
    expect(gbd.approvalStatus).toBe("approved");
    expect(gbd.allowedUse).toBe("full");
    expect(gbd.allowedForDimensions).toEqual(["scoring_methodology"]);
    expect(gbd.license).toBeDefined();
    expect(isApprovedForFullUse(gbd)).toBe(true);
    expect([...APPROVED_REAL_SOURCE_IDS]).toContain("src-gbd-ihme");
    expect(publishable("src-gbd-ihme", "scoring_methodology")).toBe(true);
    expect(publishable("src-gbd-ihme", "nutrition")).toBe(false);
    const assessment = sourceAssessments.find((a) => a.sourceRecordId === "src-gbd-ihme");
    expect(assessment?.reviewDoc).toBe("docs/source-policy/reviews/gbd-ihme.md");
    expect(assessment?.whyNotApproved).toBeUndefined();
  });

  it("PhyFoodComp er fortsatt restricted (ikke-kommersiell) og ikke publiserbar", () => {
    expect(rec("src-phyfoodcomp").approvalStatus).toBe("restricted");
    expect(publishable("src-phyfoodcomp", "scoring_methodology")).toBe(false);
  });
});

describe("helse-kalibrerings-provenans ↔ kilderegisteret (ADR 0077/0101)", () => {
  it("alle kilde-id-ene helse-kalibreringen viser til finnes i registeret", () => {
    for (const id of calibrationSourceRecordIds()) {
      expect(findSourceRecord(id), `kalibrerings-kilde mangler i registeret: ${id}`).toBeDefined();
    }
  });

  it("salt-per-porsjon-ankeret peker på en Helsedir-kilde godkjent for scoring_methodology", () => {
    const helsedir = findSourceRecord("src-helsedir-kostrad");
    expect(helsedir?.allowedForDimensions).toContain("scoring_methodology");
    // Samme kilde-id som Helsedir-metodikk-snapshotet (@etisk-mat/public-data) dokumenterer.
    expect(helsedir?.publisher).toContain("Helsedirektoratet");
  });

  it("mikronæringskalibreringen er forankret i registrerte Helsedir-/NNR-kilder", () => {
    for (const id of HEALTH_MICRONUTRIENT_CALIBRATION.sourceRecordIds) {
      expect(findSourceRecord(id), `mikronæringskilde mangler i registeret: ${id}`).toBeDefined();
    }
  });
});

describe("isApprovedSourceUrl (ADR 0051 – godkjent-domene-merking)", () => {
  it("godtar en URL på et godkjent kildedomene (Matvaretabellen)", () => {
    expect(isApprovedSourceUrl("https://www.matvaretabellen.no/naringsinnhold/fløte")).toBe(true);
    // Uten www og med annen sti teller også (vertsnavn-match).
    expect(isApprovedSourceUrl("https://matvaretabellen.no/api/foods")).toBe(true);
  });

  it("avviser en URL på et ikke-godkjent domene", () => {
    expect(isApprovedSourceUrl("https://example.invalid/whatever")).toBe(false);
    expect(isApprovedSourceUrl("https://random-blog.example.com/kremflote")).toBe(false);
  });

  it("returnerer false for en ugyldig/ikke-http URL", () => {
    expect(isApprovedSourceUrl("ikke en url")).toBe(false);
    expect(isApprovedSourceUrl("")).toBe(false);
  });
});
