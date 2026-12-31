import { describe, expect, it } from "vitest";
import {
  EvidenceItem,
  Ingredient,
  IngredientWelfareSource,
  WelfareSourceAnimal,
} from "@etisk-mat/domain";
import { WELFARE_CRITICAL_THRESHOLD, welfareScoreV1 } from "@etisk-mat/scoring";
import {
  animaliaHenWelfareEvidence,
  cattleWelfareEvidenceByIngredientId,
  INGREDIENT_WELFARE_SOURCES,
  NON_NORWEGIAN_DAIRY_IDS,
  pipelineWelfareEvidenceByIngredientId,
  welfareEvidenceForSource,
} from "./index";

// Kun norsk meieri-kontekst; parmesan (italiensk) er bevisst utelatt (Codex P2).
const DAIRY_IDS = ["ing-mvt-melk", "ing-mvt-smor", "ing-mvt-gulost"];
const WQ_UNITS = [
  "wq_behaviour",
  "wq_environment",
  "wq_feeding",
  "wq_health",
  "wq_slaughter",
].sort();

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

  it("dekker egg (verpehøns) for BÅDE eksempel- og korpus-id med riktig subjectId", () => {
    // Tidligere var egg-velferd kun nøklet `ing-egg` (eksempel), så `ing-mvt-egg` (pipeline-
    // oppskriftene) fikk ingen velferd. Begge skal nå ha fem gyldige wq_*-bevis.
    const exampleEgg = animaliaHenWelfareEvidence;
    const pipelineEgg = pipelineWelfareEvidenceByIngredientId.get("ing-mvt-egg") ?? [];
    for (const [id, evidence] of [
      ["ing-egg", exampleEgg],
      ["ing-mvt-egg", pipelineEgg],
    ] as const) {
      expect(evidence).toHaveLength(5);
      for (const ev of evidence) {
        expect(() => EvidenceItem.parse(ev)).not.toThrow();
        expect(ev.dimension).toBe("welfare");
        expect(ev.valueBasis).toBe("absolute");
        expect(ev.subjectId).toBe(id);
        expect(ev.source.sourceVersion ?? "").toContain("verpehøns");
      }
      expect(evidence.map((e) => e.valueUnit).sort()).toEqual(WQ_UNITS);
    }
  });

  it("kildedyr-seedet (ADR 0136) klassifiserer kumelkprodukter som melkeku og egg som verpehøne", () => {
    // Registeret er gyldige IngredientWelfareSource-oppføringer.
    for (const src of INGREDIENT_WELFARE_SOURCES) {
      expect(() => IngredientWelfareSource.parse(src)).not.toThrow();
    }
    const byId = new Map(INGREDIENT_WELFARE_SOURCES.map((s) => [s.ingredientId, s] as const));
    for (const id of DAIRY_IDS) {
      expect(byId.get(id)?.sourceAnimal).toBe("melkeku");
    }
    expect(byId.get("ing-mvt-egg")?.sourceAnimal).toBe("verpehøne");
    // Parmesan (italiensk) er ikke klassifisert som melkeku.
    expect(byId.has("ing-mvt-parmesan")).toBe(false);
  });

  it("pipeline-velferdskartet er nøyaktig kildedyr-seedets oppføringer (ADR 0136)", () => {
    const expected = INGREDIENT_WELFARE_SOURCES.map((s) => s.ingredientId);
    expect(expected).toContain("ing-challah");
    expect([...pipelineWelfareEvidenceByIngredientId.keys()].sort()).toEqual(expected.sort());
  });

  it("welfareEvidenceForSource velger riktig rubrikk per kildedyr (samme dyr → samme velferd)", () => {
    // Et kumelkprodukt uten egen oppføring (f.eks. matfløte) gir IDENTISK velferd som melk når det
    // klassifiseres som melkeku – velferd følger kildedyret, ikke prosesseringen.
    const matflote = welfareEvidenceForSource("ing-mvt-matflote", "melkeku");
    const melk = cattleWelfareEvidenceByIngredientId.get("ing-mvt-melk") ?? [];
    expect(matflote).toHaveLength(5);
    expect(matflote.map((e) => e.value).sort()).toEqual(melk.map((e) => e.value).sort());
    for (const ev of matflote) expect(ev.subjectId).toBe("ing-mvt-matflote");
  });

  it("mapper IKKE parmesan (italiensk – norske velferdsfakta gjelder ikke) (Codex P2)", () => {
    // Denylisten er forsvar i dybden: parmesan utelukkes selv om den skulle dukke opp i acquired.
    expect(NON_NORWEGIAN_DAIRY_IDS.has("ing-mvt-parmesan")).toBe(true);
    expect(cattleWelfareEvidenceByIngredientId.has("ing-mvt-parmesan")).toBe(false);
    expect(pipelineWelfareEvidenceByIngredientId.has("ing-mvt-parmesan")).toBe(false);
  });
});

describe("Sau/lam/geit-velferd (welfare-rubric-sheep/goat@0.1.0, ADR 0137)", () => {
  it("sau, lam og geit gir fem gyldige wq_*-bevis med riktig kilde og subjectId", () => {
    for (const animal of ["sau", "lam", "geit"] as const) {
      const evidence = welfareEvidenceForSource("ing-mvt-test", animal);
      expect(evidence).toHaveLength(5);
      for (const ev of evidence) {
        expect(() => EvidenceItem.parse(ev)).not.toThrow();
        expect(ev.dimension).toBe("welfare");
        expect(ev.valueBasis).toBe("absolute");
        expect(ev.subjectId).toBe("ing-mvt-test");
        expect(ev.source.sourceRecordId).toBe("src-animalia-kjottets-tilstand");
        expect(ev.confidence).toBeGreaterThan(0);
        expect(ev.confidence).toBeLessThan(1);
      }
      expect(evidence.map((e) => e.valueUnit).sort()).toEqual(WQ_UNITS);
    }
  });

  it("sau og lam deler sheep-rubrikken (samme verdier), men claim-etiketten skiller dem", () => {
    const sau = welfareEvidenceForSource("ing-mvt-fenalar", "sau");
    const lam = welfareEvidenceForSource("ing-mvt-fenalar", "lam");
    // Samme driftssystem ⇒ identiske wq_*-verdier.
    expect(lam.map((e) => e.value).sort()).toEqual(sau.map((e) => e.value).sort());
    // Sporbarhet: etiketten i claim skiller sau fra lam.
    expect(sau.every((e) => e.claim.startsWith("Sau "))).toBe(true);
    expect(lam.every((e) => e.claim.startsWith("Lam "))).toBe(true);
  });

  it("geit-velferd siterer geit-seksjonen, ikke storfe/verpehøns", () => {
    for (const ev of welfareEvidenceForSource("ing-mvt-geitost", "geit")) {
      expect(ev.source.sourceVersion ?? "").toContain("geit");
      expect(ev.source.sourceVersion ?? "").not.toContain("storfe");
      expect(ev.source.sourceVersion ?? "").not.toContain("verpehøns");
    }
  });
});

describe("Gris/slaktekylling-velferd (welfare-rubric-pig/broiler@0.1.0, ADR 0141)", () => {
  it("gris og slaktekylling gir fem gyldige wq_*-bevis med riktig kilde og subjectId", () => {
    for (const animal of ["gris", "slaktekylling"] as const) {
      const evidence = welfareEvidenceForSource("ing-mvt-test", animal);
      expect(evidence).toHaveLength(5);
      for (const ev of evidence) {
        expect(() => EvidenceItem.parse(ev)).not.toThrow();
        expect(ev.dimension).toBe("welfare");
        expect(ev.valueBasis).toBe("absolute");
        expect(ev.subjectId).toBe("ing-mvt-test");
        expect(ev.source.sourceRecordId).toBe("src-animalia-kjottets-tilstand");
        expect(ev.confidence).toBeGreaterThan(0);
        expect(ev.confidence).toBeLessThan(1);
      }
      expect(evidence.map((e) => e.valueUnit).sort()).toEqual(WQ_UNITS);
    }
  });

  it("gris-velferd siterer svin-seksjonen, ikke fjørfe/storfe, med godkjente delskårer", () => {
    const evidence = welfareEvidenceForSource("ing-mvt-svinekjott", "gris");
    for (const ev of evidence) {
      expect(ev.claim.startsWith("Gris ")).toBe(true);
      expect(ev.source.sourceVersion ?? "").toContain("svin");
      expect(ev.source.sourceVersion ?? "").not.toContain("slaktekylling");
      expect(ev.source.sourceVersion ?? "").not.toContain("storfe");
    }
    const value = (unit: string) => evidence.find((e) => e.valueUnit === unit)!.value;
    expect(value("wq_health")).toBe(60);
    expect(value("wq_environment")).toBe(40);
  });

  it("slaktekylling-velferd siterer slaktekylling-seksjonen med godkjente delskårer", () => {
    const evidence = welfareEvidenceForSource("ing-mvt-kyllingfilet", "slaktekylling");
    for (const ev of evidence) {
      expect(ev.claim.startsWith("Slaktekylling ")).toBe(true);
      expect(ev.source.sourceVersion ?? "").toContain("slaktekylling");
      expect(ev.source.sourceVersion ?? "").not.toContain("svin");
    }
    const value = (unit: string) => evidence.find((e) => e.valueUnit === unit)!.value;
    // Atferd er lavest for slaktekylling (store flokker + hurtigvoksende hybrider).
    expect(value("wq_behaviour")).toBe(35);
    expect(value("wq_health")).toBe(55);
  });
});

describe("Kalkun/and-velferd (welfare-rubric-turkey/duck@0.1.0, ADR 0151)", () => {
  it("kalkun og and gir fem gyldige wq_*-bevis med riktig kilde og subjectId", () => {
    for (const animal of ["kalkun", "and"] as const) {
      const evidence = welfareEvidenceForSource("ing-mvt-test", animal);
      expect(evidence).toHaveLength(5);
      for (const ev of evidence) {
        expect(() => EvidenceItem.parse(ev)).not.toThrow();
        expect(ev.dimension).toBe("welfare");
        expect(ev.valueBasis).toBe("absolute");
        expect(ev.subjectId).toBe("ing-mvt-test");
        expect(ev.source.sourceRecordId).toBe("src-animalia-kjottets-tilstand");
        expect(ev.confidence).toBeGreaterThan(0);
        expect(ev.confidence).toBeLessThan(1);
      }
      expect(evidence.map((e) => e.valueUnit).sort()).toEqual(WQ_UNITS);
    }
  });

  it("kalkun-velferd siterer slaktekalkun-seksjonen med godkjente delskårer", () => {
    const evidence = welfareEvidenceForSource("ing-mvt-kalkunfilet", "kalkun");
    for (const ev of evidence) {
      expect(ev.claim.startsWith("Kalkun ")).toBe(true);
      expect(ev.source.sourceVersion ?? "").toContain("slaktekalkun");
      expect(ev.source.sourceVersion ?? "").not.toContain("svin");
    }
    const value = (unit: string) => evidence.find((e) => e.valueUnit === unit)!.value;
    // Lavere helse enn slaktekylling (55) pga. høyere dødelighet.
    expect(value("wq_health")).toBe(50);
    expect(value("wq_environment")).toBe(40);
  });

  it("and-velferd er lavest på atferd og siterer and-kilden (ingen program/badevann)", () => {
    const evidence = welfareEvidenceForSource("ing-mvt-andebryst", "and");
    for (const ev of evidence) {
      expect(ev.claim.startsWith("And ")).toBe(true);
      expect(ev.source.sourceVersion ?? "").toContain("and");
    }
    const value = (unit: string) => evidence.find((e) => e.valueUnit === unit)!.value;
    // Vannfugl uten badevann: atferd lavest, og under slaktekyllings atferd (35).
    expect(value("wq_behaviour")).toBe(22);
    expect(value("wq_health")).toBe(40);
  });
});

describe("Storfe til kjøtt (welfare-rubric-beef@0.1.0, #760)", () => {
  const evidence = welfareEvidenceForSource("ing-oksekjott", "storfe");

  it("gir fem gyldige bevis med lav sikkerhet og riktig kilde per delskår", () => {
    for (const ev of evidence) {
      expect(() => EvidenceItem.parse(ev)).not.toThrow();
      expect(ev.subjectId).toBe("ing-oksekjott");
      expect(ev.confidence).toBe(0.3);
    }
    const sources = Object.fromEntries(
      evidence.map((ev) => [ev.valueUnit, ev.source.sourceRecordId]),
    );
    expect(sources).toEqual({
      wq_health: "src-animalia-kjottets-tilstand",
      wq_slaughter: "src-animalia-kjottets-tilstand",
      wq_environment: "src-mattilsynet-opendata",
      wq_behaviour: "src-mattilsynet-opendata",
      wq_feeding: "src-mattilsynet-opendata",
    });
  });

  // Regnet for hånd i #760: 0,15·55 + 0,20·45 + 0,30·60 + 0,20·45 + 0,15·50 = 51,75.
  it("storfekjøtt får 51,75, og melk beholder 58,5 fra melkeku", () => {
    const score = (canonicalName: string, category: string, items: EvidenceItem[]) => {
      const ingredient = Ingredient.parse({
        id: items[0]!.subjectId,
        slug: "test",
        canonicalName,
        category,
        createdAt: "2026-12-26T00:00:00.000Z",
        updatedAt: "2026-12-26T00:00:00.000Z",
      });
      const result = welfareScoreV1({ ingredient, evidence: items });
      return result.applicable ? result.score.value : undefined;
    };
    const milk = welfareEvidenceForSource("ing-mvt-melk", "melkeku");
    expect(score("Oksekjøtt", "kjøtt", evidence)).toBeCloseTo(51.75, 10);
    expect(score("Melk", "meieri", milk)).toBeCloseTo(58.5, 10);
  });
});

describe("Villfanget fisk (welfare-rubric-wild-fish@0.1.0, #1013)", () => {
  const NOTICE = "Villfanget fisk har levd fritt, men blir sjelden bedøvet før den dør.";
  const cod = Ingredient.parse({
    id: "ing-torsk",
    slug: "torsk",
    canonicalName: "Torsk",
    category: "fisk_skalldyr",
    createdAt: "2026-12-31T00:00:00.000Z",
    updatedAt: "2026-12-31T00:00:00.000Z",
  });
  const evidence = welfareEvidenceForSource(cod.id, "villfisk");

  // Regnet for hånd i #1013: 0,15·50 + 0,20·60 + 0,30·45 + 0,20·65 + 0,15·15 = 48,25.
  it("får 48,25 med sikkerhet 0,2, og leseren får vite at fisken sjelden bedøves", () => {
    const result = welfareScoreV1({ ingredient: cod, evidence });
    if (!result.applicable) throw new Error("Torsk skal ha skår");
    expect(result.score.value).toBeCloseTo(48.25, 10);
    expect(result.score.confidence).toBeCloseTo(0.2, 10);
    expect(result.criticalFlags).toEqual([]);
    expect(result.score.explanation.notices).toEqual([NOTICE]);
  });

  it("siterer stortingsmeldingen og Havforskningsinstituttet, ikke Fiskehelserapporten", () => {
    expect(
      Object.fromEntries(evidence.map((ev) => [ev.valueUnit, ev.source.sourceRecordId])),
    ).toEqual({
      wq_environment: "src-meld-st-8-dyrevelferd",
      wq_health: "src-havforskningsinstituttet-dyrevelferd",
      wq_behaviour: "src-meld-st-8-dyrevelferd",
      wq_slaughter: "src-meld-st-8-dyrevelferd",
      wq_feeding: "src-meld-st-8-dyrevelferd",
    });
  });

  it("bare slakt av villfisk er et godtatt kritisk funn, for alle kildedyr", () => {
    const evidenceByAnimal = WelfareSourceAnimal.options.flatMap((animal) =>
      welfareEvidenceForSource("ing-test", animal).map((ev) => ({ animal, ev })),
    );
    const ids = (rows: typeof evidenceByAnimal) =>
      rows.map(({ animal, ev }) => `${animal} ${ev.valueUnit}`);
    expect(ids(evidenceByAnimal.filter(({ ev }) => ev.acceptedCriticalFinding))).toEqual([
      "villfisk wq_slaughter",
    ]);
    expect(
      ids(evidenceByAnimal.filter(({ ev }) => ev.value! < WELFARE_CRITICAL_THRESHOLD)),
    ).toEqual(["villfisk wq_slaughter"]);
  });
});
