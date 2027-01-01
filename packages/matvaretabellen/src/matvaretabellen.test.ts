import { describe, expect, it } from "vitest";
import {
  AttributeProvenance,
  EvidenceItem,
  Ingredient,
  Recipe,
  SourceRecord,
  lineGrams,
} from "@etisk-mat/domain";
import {
  assessEvidenceSourceApproval,
  estimateRecipeNutrientsPerServing,
} from "@etisk-mat/scoring";
import snapshotJson from "./fixtures/matvaretabellen-test-snapshot.json";
import { resolvePortionMassFacts, resolveSpoonDensityFact, servingPortionOf } from "./mapFood";
import {
  ACQUIRED_SELECTION,
  INGREDIENT_SELECTION,
  MATVARETABELLEN_LICENSE,
  MATVARETABELLEN_SOURCE_RECORD_ID,
  MAPPED_VALUE_UNITS,
  ALL_VALUE_UNITS,
  NUTRITION_SCORE_DIMENSION,
  Snapshot,
  computeSnapshotHash,
  matvaretabellenImport,
  matvaretabellenTestSnapshot,
} from "./index";
import { vitaminASnapshot } from "./vitaminARe";

const TS = "2026-06-08T00:00:00.000Z";

/**
 * Korpuset = kuratert basis (`INGREDIENT_SELECTION`) + auto-hentede mappinger fra
 * datainnhentingsagenten (`ACQUIRED_SELECTION`, ADR 0073). Snapshotet skal samsvare med begge.
 */
const COMBINED_SELECTION = [...INGREDIENT_SELECTION, ...ACQUIRED_SELECTION];

/**
 * Domeneenhetene testimporten skal dekke per ingrediens. `Mono+Di` (totalt sukker) mappes nå til
 * BÅDE `g_total_sugar` (kanonisk, ADR 0100) og `g_sugar` (legacy-alias), så settet er ti enheter.
 */
const ALLOWED_UNITS = [
  "kcal",
  "kJ",
  "g_protein",
  "g_fat",
  "g_carbohydrate",
  "g_fiber",
  "g_total_sugar",
  "g_sugar",
  "g_saturated_fat",
  "g_salt",
].sort();

describe("Matvaretabellen test-snapshot (rå-schema)", () => {
  it("validerer mot Snapshot-råschemaet", () => {
    expect(() => Snapshot.parse(snapshotJson)).not.toThrow();
  });

  it("er et kontrollert utvalg (ikke fullimport) med nøyaktig de valgte matvarekodene", () => {
    // Kuratert + auto-hentet korpus som vokser med oppskriftsimporten (ADR 0058/0073) – aldri fullimport.
    expect(matvaretabellenTestSnapshot.rows.length).toBeGreaterThanOrEqual(3);
    expect(matvaretabellenTestSnapshot.rows.length).toBeLessThanOrEqual(500);
    expect(matvaretabellenTestSnapshot.rows.length).toBe(COMBINED_SELECTION.length);
    const foodIds = matvaretabellenTestSnapshot.rows.map((r) => r.raw.foodId).sort();
    const selectionFoodIds = COMBINED_SELECTION.map((s) => s.foodId).sort();
    expect(foodIds).toEqual(selectionFoodIds);
  });

  it("er merket som kontrollert testimport (ikke fullimport) fra Matvaretabellen", () => {
    expect(matvaretabellenTestSnapshot._meta.isFullImport).toBe(false);
    expect(matvaretabellenTestSnapshot._meta.sourceRecordId).toBe("src-matvaretabellen");
    expect(matvaretabellenTestSnapshot._meta.endpoint).toContain("matvaretabellen.no");
  });

  it("har en reproduserbar snapshotHash per rad", () => {
    for (const row of matvaretabellenTestSnapshot.rows) {
      expect(computeSnapshotHash(row.raw)).toBe(row.snapshotHash);
      expect(row.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    }
  });

  it("har et snapshot-nivå retrievedAt minst like nytt som den nyeste raden (provenans-konsistens)", () => {
    // Import-provenansen bruker `_meta.retrievedAt` som run-ens startedAt/completedAt – den må ikke ligge
    // FØR den nyeste kilde-raden, ellers påstår revisjonssporet at importen ble fullført før en rad ble
    // hentet (Codex P2, oppdaget ved cheddar-innhentingen).
    const newestRow = matvaretabellenTestSnapshot.rows
      .map((r) => r.retrievedAt)
      .reduce((a, b) => (a > b ? a : b));
    expect(matvaretabellenTestSnapshot._meta.retrievedAt >= newestRow).toBe(true);
  });

  it("har en _meta.sourceCodes-beskrivelse for HVER kildekode brukt i HVER rad (ADR 0073)", () => {
    // Regresjonsvern (Codex P2): en auto-hentet rad skal aldri etterlate en kildekode uten
    // beskrivelse – ellers mister admin-review-visningen provenansen for de næringsverdiene.
    const codes = matvaretabellenTestSnapshot._meta.sourceCodes;
    for (const row of matvaretabellenTestSnapshot.rows) {
      const used = [
        row.raw.energy.sourceId,
        row.raw.calories.sourceId,
        ...row.raw.constituents.map((c) => c.sourceId),
      ];
      for (const id of used) {
        expect(
          codes[id],
          `mangler beskrivelse for kildekode ${id} (matvare ${row.raw.foodId})`,
        ).toBeTruthy();
      }
    }
  });
});

describe("Mapping til Ingredient", () => {
  it("mapper hver matvare til en gyldig, kildebasert Ingredient (needs_review, ikke eksempeldata)", () => {
    expect(matvaretabellenImport.ingredients.length).toBe(COMBINED_SELECTION.length);
    for (const ingredient of matvaretabellenImport.ingredients) {
      expect(() => Ingredient.parse(ingredient)).not.toThrow();
      expect(ingredient.isExampleData).toBe(false);
      expect(ingredient.status).toBe("needs_review");
      expect(ingredient.status).not.toBe("published");
      // Minst alle påkrevde makroenheter; pluss de valgfrie (tilsatt sukker/mikronæring) som finnes.
      expect(ingredient.evidenceIds.length).toBeGreaterThanOrEqual(MAPPED_VALUE_UNITS.length);
    }
  });

  it("har evidenceIds som peker på faktisk importerte EvidenceItem", () => {
    const evidenceIds = new Set(matvaretabellenImport.evidence.map((e) => e.id));
    for (const ingredient of matvaretabellenImport.ingredients) {
      for (const id of ingredient.evidenceIds) {
        expect(evidenceIds.has(id)).toBe(true);
      }
    }
  });

  it("utleder tetthet fra dl-porsjonen og gram-per-stykk kun fra ekte stk-porsjon (ADR 0060)", () => {
    const byId = new Map(matvaretabellenImport.ingredients.map((i) => [i.id, i] as const));
    // Tetthet fra dl-porsjon: melk 100 g/dl = 1,0; smør 90 g/dl = 0,9; salt 130 g/dl = 1,3.
    expect(byId.get("ing-mvt-melk")?.densityGramPerMl).toBe(1);
    expect(byId.get("ing-mvt-smor")?.densityGramPerMl).toBe(0.9);
    expect(byId.get("ing-mvt-salt")?.densityGramPerMl).toBe(1.3);
    // gram-per-stykk fra ekte «stk»-porsjon: løk 160 g, gulrot 80 g, hvitløk 45 g (helt løk).
    expect(byId.get("ing-mvt-lok")?.gramPerPiece).toBe(160);
    expect(byId.get("ing-mvt-gulrot")?.gramPerPiece).toBe(80);
    // Små og store stykker har egne mål bare for noen matvarer (#918).
    expect(byId.get("ing-mvt-potet")).toMatchObject({
      gramPerPiece: 55,
      gramPerPieceBySize: { liten: 30, stor: 100 },
    });
    expect(byId.get("ing-mvt-gulrot")?.gramPerPieceBySize).toBeUndefined();
    // Vekten av en liten løk er fra USDA (ADR 20261231-d6v7).
    expect(byId.get("ing-mvt-lok")?.gramPerPieceBySize).toEqual({ liten: 70 });
    expect(byId.get("ing-mvt-hvitlok")?.gramPerPiece).toBe(45);
    // ADR 0123: kildebelagt delenhets-standardvekt for hvitløk – «1 fedd = 3 g» fra porsjonsdataen
    // (samtidig som hel-vare-vekten på 45 g fortsatt utledes for hele løk).
    expect(byId.get("ing-mvt-hvitlok")?.gramPerCountedUnit).toEqual({ fedd: 3 });
    // Codex P2: skje-/glass-porsjoner (portionName ≠ "stk") blir ALDRI gram-per-stykk.
    // Salt (teskje), pepper (teskje), smør (pr brødskive/beger), melk (glass) → ingen gramPerPiece.
    expect(byId.get("ing-mvt-salt")?.gramPerPiece).toBeUndefined();
    expect(byId.get("ing-mvt-pepper")?.gramPerPiece).toBeUndefined();
    expect(byId.get("ing-mvt-smor")?.gramPerPiece).toBeUndefined();
    expect(byId.get("ing-mvt-melk")?.gramPerPiece).toBeUndefined();
  });

  it("utleder tetthet fra teskje-porsjonen når dl mangler (ADR 0126): pepper, muskat", () => {
    const byId = new Map(matvaretabellenImport.ingredients.map((i) => [i.id, i] as const));
    // Pepper: kun «1 teskje = 3 g» (ingen dl) → tetthet 3/5 = 0,6 g/ml.
    expect(byId.get("ing-mvt-pepper")?.densityGramPerMl).toBe(0.6);
    // Muskat: «1 teskje = 4 g» → 4/5 = 0,8 g/ml.
    expect(byId.get("ing-mvt-muskatnott")?.densityGramPerMl).toBe(0.8);
    // dl-tetthet har forrang: salt har BÅDE dl (130 g) og teskje (7 g) → dl vinner (1,3, ikke 1,4).
    expect(byId.get("ing-mvt-salt")?.densityGramPerMl).toBe(1.3);
  });

  it("utleder FAO-tetthet for jalapeño (ml-målt) der Matvaretabellen mangler volum (ADR 0127)", () => {
    const byId = new Map(matvaretabellenImport.ingredients.map((i) => [i.id, i] as const));
    // Jalapeño har bare stk-porsjon (14 g) i Matvaretabellen, ingen dl/skje → ingen volum-tetthet.
    // FAO «Chili, red» (0,5 g/ml) via NORWEGIAN_TO_FAO gir tetthet så ml-målt jalapeño kan veies.
    expect(byId.get("ing-mvt-jalape-o")?.densityGramPerMl).toBe(0.5);
    // Hel-vare-vekten (stk) består ved siden av tettheten.
    expect(byId.get("ing-mvt-jalape-o")?.gramPerPiece).toBe(14);
  });

  it("Chilipulver hentet inn med skje-tetthet 0,6 g/ml (ADR 0129; kilde for kajennepepper-lån)", () => {
    const byId = new Map(matvaretabellenImport.ingredients.map((i) => [i.id, i] as const));
    const chili = byId.get("ing-mvt-chilipulver");
    expect(chili?.category).toBe("krydder_urter");
    // Teskje 3 g / 5 ml = 0,6 g/ml (ADR 0126-skjelogikken). Kajennepepper låner denne tettheten + næring.
    expect(chili?.densityGramPerMl).toBe(0.6);
  });

  it("FAO-aliaset har forrang foran skje-tetthet (ADR 0126): hvitløkspulver, bakepulver", () => {
    const byId = new Map(matvaretabellenImport.ingredients.map((i) => [i.id, i] as const));
    // Begge har teskje-porsjon OG FAO-alias; FAO skal vinne (ts-tetthet ville gitt hhv. 0,8 og 1,2).
    expect(byId.get("ing-mvt-hvitlokspulver")?.densityGramPerMl).toBe(0.32);
    expect(byId.get("ing-mvt-bakepulver")?.densityGramPerMl).toBe(0.9);
  });
});

describe("resolveSpoonDensityFact (ADR 0126): tetthet fra teskje/spiseskje", () => {
  it("utleder tetthet fra teskje (1 ts = 5 ml): 3 g → 0,6 g/ml", () => {
    const fact = resolveSpoonDensityFact([
      { portionName: "teskje", portionUnit: "stk", quantity: 3, unit: "g" },
    ]);
    expect(fact?.field).toBe("densityGramPerMl");
    expect(fact?.value).toBe(0.6);
    expect(fact?.attributeUnit).toBe("g/ml");
    expect(fact?.sourceMeasure).toBe("1 teskje = 3 g (5 ml)");
  });

  it("foretrekker teskje framfor spiseskje når begge finnes", () => {
    const fact = resolveSpoonDensityFact([
      { portionName: "spiseskje", portionUnit: "stk", quantity: 13, unit: "g" },
      { portionName: "teskje", portionUnit: "stk", quantity: 5, unit: "g" },
    ]);
    expect(fact?.value).toBe(1); // teskje 5/5 = 1,0 (ikke spiseskje 13/15 ≈ 0,867)
  });

  it("bruker spiseskje (1 ss = 15 ml) når teskje mangler", () => {
    const fact = resolveSpoonDensityFact([
      { portionName: "spiseskje", portionUnit: "stk", quantity: 9, unit: "g" },
    ]);
    expect(fact?.value).toBe(0.6); // 9/15 = 0,6
    expect(fact?.sourceMeasure).toBe("1 spiseskje = 9 g (15 ml)");
  });

  it("hopper over et toppet skjemål (#694): honning får tetthet fra spiseskjeen", () => {
    // Lest direkte fra Matvaretabellen 09.003: 1 ts = 11 g (2,2 g/ml) og 1 ss = 22 g (22/15 = 1,4667).
    const honey = matvaretabellenImport.ingredients.find((item) => item.id === "ing-mvt-honning");
    expect(honey?.densityGramPerMl).toBe(1.4667);
    // Eggerøre, 02.008: bare 1 ss = 30 g (2 g/ml). Da finnes ingen brukbar tetthet.
    expect(
      resolveSpoonDensityFact([
        { portionName: "spiseskje", portionUnit: "stk", quantity: 30, unit: "g" },
      ]),
    ).toBeUndefined();
    // Salt, 12.022: 1 ts = 7 g (1,4 g/ml) er tungt, men riktig, og beholdes.
    expect(
      resolveSpoonDensityFact([
        { portionName: "teskje", portionUnit: "stk", quantity: 7, unit: "g" },
      ])?.value,
    ).toBe(1.4);
  });

  it("returnerer undefined uten skje-porsjon (ingen påstand uten kilde)", () => {
    expect(
      resolveSpoonDensityFact([
        { portionName: "stk", portionUnit: "stk", quantity: 80, unit: "g" },
      ]),
    ).toBeUndefined();
    expect(resolveSpoonDensityFact([])).toBeUndefined();
  });
});

// Standardvekt-heuristikken (ADR 0092) testes DIREKTE på resolvePortionMassFacts, uavhengig av hvilke
// matvarer som ligger i snapshoten – så den dekker størrelsesvarianter selv om de aktuelle varene
// (avokado/lime/potet) først kommer inn i korpuset via oppskriftsimporten.
describe("resolvePortionMassFacts: standardvekt fra størrelsesvarianter (ADR 0092)", () => {
  const gpp = (portions: Parameters<typeof resolvePortionMassFacts>[0]): number | undefined =>
    resolvePortionMassFacts(portions).find((f) => f.field === "gramPerPiece")?.value;

  it("midtpunkt av «liten»/«stor» når «middels» mangler (avokado-mønster: 130/220 → 175)", () => {
    expect(
      gpp([
        { portionName: "stk (liten)", portionUnit: "stk", quantity: 130, unit: "g" },
        { portionName: "stk (stor)", portionUnit: "stk", quantity: 220, unit: "g" },
      ]),
    ).toBe(175);
  });

  it("største hele stykk ved duplikate «stk»-mål + delstykker (lime-mønster → 65)", () => {
    expect(
      gpp([
        { portionName: "stk", portionUnit: "stk", quantity: 65, unit: "g" },
        { portionName: "skive", portionUnit: "stk", quantity: 10, unit: "g" },
        { portionName: "båt", portionUnit: "stk", quantity: 10, unit: "g" },
        { portionName: "stk", portionUnit: "stk", quantity: 17, unit: "g" },
      ]),
    ).toBe(65);
  });

  it("foretrekker «middels» når den finnes (potet-mønster → 55)", () => {
    expect(
      gpp([
        { portionName: "stk (stor)", portionUnit: "stk", quantity: 100, unit: "g" },
        { portionName: "stk (liten)", portionUnit: "stk", quantity: 30, unit: "g" },
        { portionName: "stk (middels)", portionUnit: "stk", quantity: 55, unit: "g" },
      ]),
    ).toBe(55);
  });

  it("enkelt «stk» gir den vekten (løk-mønster → 160)", () => {
    expect(
      gpp([
        { portionName: "desiliter", portionUnit: "dl", quantity: 55, unit: "g" },
        { portionName: "stk", portionUnit: "stk", quantity: 160, unit: "g" },
      ]),
    ).toBe(160);
  });

  it("Codex P2: skje/glass/fedd (portionName ≠ «stk») blir ALDRI gram-per-stykk", () => {
    expect(
      gpp([
        { portionName: "spiseskje", portionUnit: "stk", quantity: 15, unit: "g" },
        { portionName: "glass", portionUnit: "stk", quantity: 200, unit: "g" },
        { portionName: "fedd", portionUnit: "stk", quantity: 3, unit: "g" },
      ]),
    ).toBeUndefined();
  });
});

// Delenhets-standardvekter (ADR 0123): de samme porsjonene resolvePortionMassFacts filtrerte BORT for
// gramPerPiece skal nå utledes som `gramPerCountedUnit`, nøklet per delenhet.
describe("resolvePortionMassFacts: delenhets-standardvekter (ADR 0123)", () => {
  const subUnits = (
    portions: Parameters<typeof resolvePortionMassFacts>[0],
  ): Record<string, number> =>
    Object.fromEntries(
      resolvePortionMassFacts(portions)
        .filter((f) => f.field === "gramPerCountedUnit")
        .map((f) => [f.countedUnit, f.value]),
    );

  it("utleder «1 fedd = 3 g» ved siden av hel-vare-vekten (hvitløk-mønster)", () => {
    const facts = resolvePortionMassFacts([
      { portionName: "fedd", portionUnit: "stk", quantity: 3, unit: "g" },
      { portionName: "stk", portionUnit: "stk", quantity: 45, unit: "g" },
    ]);
    expect(facts.find((f) => f.field === "gramPerPiece")?.value).toBe(45);
    const fedd = facts.find((f) => f.field === "gramPerCountedUnit" && f.countedUnit === "fedd");
    expect(fedd?.value).toBe(3);
    expect(fedd?.attributeUnit).toBe("g");
  });

  it("nøkler flere delenheter hver for seg (skive + båt)", () => {
    expect(
      subUnits([
        { portionName: "stk", portionUnit: "stk", quantity: 65, unit: "g" },
        { portionName: "skive", portionUnit: "stk", quantity: 10, unit: "g" },
        { portionName: "båt", portionUnit: "stk", quantity: 12, unit: "g" },
      ]),
    ).toEqual({ skive: 10, båt: 12 });
  });

  it("«2 stalks celery» veier to stilker, og «2 celery» to hele (#1064)", () => {
    // Matvaretabellen 06.068: 1 stilk = 33 g, 1 stk = 380 g.
    const celery = matvaretabellenImport.ingredients.find(
      ({ id }) => id === "ing-mvt-stangselleri",
    )!;
    const two = { displayQuantity: 2, displayUnit: "stk" };
    expect(lineGrams({ ...two, countedUnit: "stilk" }, celery)).toBe(66);
    expect(lineGrams({ ...two, countedUnit: null }, celery)).toBe(760);
    // 06.748: 1 bukett = 25 g.
    const broccoli = matvaretabellenImport.ingredients.find(({ id }) => id === "ing-mvt-brokkoli")!;
    expect(broccoli.gramPerCountedUnit).toEqual({ bukett: 25 });
  });

  it("leser filet og blad, og porsjonen er fortsatt tabellens egen", () => {
    // 04.220 Laks, oppdrett, rå og 06.059 Isbergsalat, rå.
    const salmon = [
      { portionName: "filet", portionUnit: "stk", quantity: 125, unit: "g" },
      { portionName: "porsjon", portionUnit: "stk", quantity: 175, unit: "g" },
    ];
    expect(subUnits(salmon)).toEqual({ filet: 125 });
    const row = { ...matvaretabellenTestSnapshot.rows[0]!, portions: salmon };
    expect(servingPortionOf(row)?.grams).toBe(175);
    expect(
      subUnits([{ portionName: "blad", portionUnit: "stk", quantity: 40, unit: "g" }]),
    ).toEqual({ blad: 40 });
  });

  it("ikke-delenheter (spiseskje/glass/boks) gir INGEN delenhets-vekt", () => {
    expect(
      subUnits([
        { portionName: "spiseskje", portionUnit: "stk", quantity: 15, unit: "g" },
        { portionName: "glass", portionUnit: "stk", quantity: 200, unit: "g" },
        { portionName: "boks", portionUnit: "stk", quantity: 400, unit: "g" },
      ]),
    ).toEqual({});
  });
});

// Næringsbevis vs. masse-bevis (ADR 0060/0123): masse-faktatall (tetthet/gram-per-stykk/gram-per-
// delenhet) er en egen bevistype uten dimension/value, blandet inn i de samme importarrayene.
const isMassEvidence = (id: string): boolean =>
  /-density$|-grampiece(?:-liten|-stor)?$|-countedunit-/.test(id);

describe("Mapping til EvidenceItem", () => {
  // Vitamin A i RE er hentet for seg (#846) og har sitt eget fingeravtrykk.
  const snapshotHashes = new Set([
    ...matvaretabellenTestSnapshot.rows.map((r) => r.snapshotHash),
    vitaminASnapshot.snapshotHash,
  ]);
  const nutritionEvidence = matvaretabellenImport.evidence.filter((e) => !isMassEvidence(e.id));
  const massEvidence = matvaretabellenImport.evidence.filter((e) => isMassEvidence(e.id));

  it("hvert næringsbevis er gyldig og har korrekt næringskontrakt og kildemetadata", () => {
    for (const ev of nutritionEvidence) {
      expect(() => EvidenceItem.parse(ev)).not.toThrow();
      // Næringstall bæres som ScoreDimension `health` (input til helseskår), per_100g.
      expect(ev.dimension).toBe(NUTRITION_SCORE_DIMENSION);
      expect(ev.dimension).toBe("health");
      expect(ev.valueBasis).toBe("per_100g");
      expect(ev.subjectType).toBe("ingredient");
      expect(ALL_VALUE_UNITS).toContain(ev.valueUnit);
      expect(typeof ev.value).toBe("number");
      expect(ev.value).toBeGreaterThanOrEqual(0);
      // Kildemetadata i tråd med SourceRecord for Matvaretabellen.
      expect(ev.source.sourceRecordId).toBe(MATVARETABELLEN_SOURCE_RECORD_ID);
      expect(ev.source.title).toBe("Matvaretabellen");
      expect(ev.source.sourceType).toBe("database");
      expect(ev.source.retrievalMethod).toBe("api");
      expect(ev.source.reliabilityTier).toBe("high");
      expect(ev.source.license).toBe(MATVARETABELLEN_LICENSE);
      expect(ev.source.snapshotHash).toBeDefined();
      expect(snapshotHashes.has(ev.source.snapshotHash ?? "")).toBe(true);
      expect(ev.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      // Høy, men ikke absolutt confidence.
      expect(ev.confidence).toBeGreaterThanOrEqual(0.8);
      expect(ev.confidence).toBeLessThan(1);
    }
  });

  it("masse-bevis (tetthet/gram-per-stykk) er gyldig, beskrivende og fra Matvaretabellen (ADR 0060)", () => {
    expect(massEvidence.length).toBeGreaterThan(0);
    for (const ev of massEvidence) {
      expect(() => EvidenceItem.parse(ev)).not.toThrow();
      // Masse-faktatall er IKKE et næringstall: ingen dimension/value/valueUnit.
      expect(ev.dimension).toBeUndefined();
      expect(ev.value).toBeUndefined();
      expect(ev.subjectType).toBe("ingredient");
      expect(ev.source.sourceRecordId).toBe(MATVARETABELLEN_SOURCE_RECORD_ID);
    }
  });

  it("har alle påkrevde makroenheter + et delsett av de valgfrie per ingrediens (ADR 0100)", () => {
    expect([...MAPPED_VALUE_UNITS].sort()).toEqual(ALLOWED_UNITS);
    const allowed = new Set(ALL_VALUE_UNITS);
    for (const row of matvaretabellenImport.rows) {
      const units = row.evidence.filter((e) => !isMassEvidence(e.id)).map((e) => e.valueUnit);
      // Alle påkrevde makroenheter finnes for hver ingrediens.
      for (const required of MAPPED_VALUE_UNITS) expect(units).toContain(required);
      // Ingen enhet utenfor det tillatte settet (påkrevde + valgfrie), og ingen duplikater.
      for (const unit of units) expect(allowed.has(unit!)).toBe(true);
      expect(new Set(units).size).toBe(units.length);
    }
  });

  it("mapper Mono+Di til totalt sukker (g_total_sugar) – samme verdi som legacy g_sugar (ADR 0100)", () => {
    for (const row of matvaretabellenImport.rows) {
      const totalSugar = row.evidence.find((e) => e.valueUnit === "g_total_sugar");
      const legacySugar = row.evidence.find((e) => e.valueUnit === "g_sugar");
      expect(totalSugar, `mangler g_total_sugar for ${row.selection.ingredientId}`).toBeDefined();
      expect(legacySugar, `mangler g_sugar for ${row.selection.ingredientId}`).toBeDefined();
      // Begge stammer fra samme konstituent (Mono+Di) og skal bære identisk verdi.
      expect(totalSugar?.value).toBe(legacySugar?.value);
    }
  });

  it("importerer tilsatt sukker (g_added_sugar) og mikronæring der kilden har dem (ADR 0100)", () => {
    // Tilsatt sukker (`Sukker`) er nå en egen, kildebelagt verdi – distinkt fra totalt sukker
    // (`Mono+Di`). Aldri anta tilsatt = totalt; men når kilden HAR feltet, importerer vi det.
    const added = matvaretabellenImport.evidence.filter((e) => e.valueUnit === "g_added_sugar");
    expect(added.length).toBeGreaterThan(0);
    // Mikronæring importeres der den finnes (varierer per matvare).
    const iron = matvaretabellenImport.evidence.filter((e) => e.valueUnit === "mg_iron");
    expect(iron.length).toBeGreaterThan(0);
    // Tilsatt og totalt sukker er distinkte enheter (ikke samme bevis).
    for (const ev of added) expect(ev.valueUnit).not.toBe("g_total_sugar");
  });

  it("bruker kun Matvaretabellen som kilde (ingen andre kilder smugles inn)", () => {
    const sourceRecordIds = new Set(
      matvaretabellenImport.evidence.map((e) => e.source.sourceRecordId),
    );
    expect([...sourceRecordIds]).toEqual([MATVARETABELLEN_SOURCE_RECORD_ID]);
  });
});

describe("AttributeProvenance for importerte faktatall", () => {
  it("er gyldig og knytter hvert faktatall (nærings- + masse) til sitt EvidenceItem", () => {
    const evidenceIds = new Set(matvaretabellenImport.evidence.map((e) => e.id));
    // 1:1 nærings- + masse-bevis ↔ attributter.
    expect(matvaretabellenImport.attributeProvenance.length).toBe(
      matvaretabellenImport.evidence.length,
    );
    for (const attr of matvaretabellenImport.attributeProvenance) {
      expect(() => AttributeProvenance.parse(attr)).not.toThrow();
      expect(attr.subjectType).toBe("ingredient");
      const isNutrition = attr.attribute.startsWith("nutrition.per100g.");
      const isMass =
        attr.attribute === "densityGramPerMl" ||
        attr.attribute === "gramPerPiece" ||
        attr.attribute.startsWith("gramPerPieceBySize.") ||
        attr.attribute.startsWith("gramPerCountedUnit.");
      expect(isNutrition || isMass).toBe(true);
      expect(attr.evidenceIds.length).toBe(1);
      for (const id of attr.evidenceIds) {
        expect(evidenceIds.has(id)).toBe(true);
      }
    }
  });
});

describe("Kildegodkjenning (assessEvidenceSourceApproval)", () => {
  // Test-fixtures som speiler kilderegisteret. Den autoritative invarianten "kun Matvaretabellen er
  // approved blant reelle kilder" testes i packages/sources/src/sources.test.ts (der registeret bor).
  const matvareRecord = SourceRecord.parse({
    id: "src-matvaretabellen",
    title: "Matvaretabellen",
    sourceType: "database",
    url: "https://www.matvaretabellen.no/api/",
    license: MATVARETABELLEN_LICENSE,
    reliabilityTier: "high",
    approvalStatus: "approved",
    allowedUse: "full",
    allowedForDimensions: ["nutrition"],
    retrievalMethodsAllowed: ["api"],
    createdAt: TS,
    updatedAt: TS,
  });
  const candidateRecord = SourceRecord.parse({
    id: "src-annen-kandidat",
    title: "Annen kandidatkilde (test-fixture)",
    sourceType: "database",
    reliabilityTier: "medium",
    approvalStatus: "candidate",
    createdAt: TS,
    updatedAt: TS,
  });
  const sourceRecordsById = new Map([
    [matvareRecord.id, matvareRecord],
    [candidateRecord.id, candidateRecord],
  ]);

  it("alle importerte bevis passerer gaten for nutrition", () => {
    const result = assessEvidenceSourceApproval({
      evidence: matvaretabellenImport.evidence,
      sourceRecordsById,
      requiredDimension: "nutrition",
    });
    expect(result.publishable).toBe(true);
    expect(result.approvedCount).toBe(matvaretabellenImport.evidence.length);
    expect(result.unapproved).toHaveLength(0);
  });

  it("samme bevis passerer IKKE for feil dimensjon (environment)", () => {
    const result = assessEvidenceSourceApproval({
      evidence: matvaretabellenImport.evidence,
      sourceRecordsById,
      requiredDimension: "environment",
    });
    expect(result.publishable).toBe(false);
    expect(result.perEvidence.every((e) => e.reason === "dimension_not_allowed")).toBe(true);
  });

  it("bevis fra en ikke-godkjent (candidate) kilde passerer ikke gaten (negativ kontroll)", () => {
    const candidateEvidence = EvidenceItem.parse({
      id: "ev-neg-control",
      subjectType: "ingredient",
      subjectId: "ing-mvt-havregryn",
      claim: "negativ kontroll",
      dimension: "health",
      value: 1,
      valueUnit: "g_protein",
      valueBasis: "per_100g",
      source: {
        id: "srcm-neg",
        sourceType: "database",
        title: "Annen kandidatkilde (test-fixture)",
        retrievedAt: TS,
        sourceRecordId: "src-annen-kandidat",
      },
      confidence: 0.5,
      retrievedAt: TS,
    });
    const result = assessEvidenceSourceApproval({
      evidence: [candidateEvidence],
      sourceRecordsById,
      requiredDimension: "nutrition",
    });
    expect(result.publishable).toBe(false);
    expect(result.unapproved[0]?.reason).toBe("not_approved");
  });
});

describe("Integrasjon med næringsaggregatoren", () => {
  it("estimateRecipeNutrientsPerServing kan bruke importerte EvidenceItem", () => {
    const havregryn = matvaretabellenImport.ingredients.find((i) => i.id === "ing-mvt-havregryn");
    expect(havregryn).toBeDefined();
    if (havregryn === undefined) return;

    const recipe = Recipe.parse({
      id: "recipe-mvt-test",
      title: "Testgrøt",
      slug: "testgrot",
      servings: 1,
      ingredients: [
        {
          ingredientId: "ing-mvt-havregryn",
          displayQuantity: 100,
          displayUnit: "g",
          canonicalQuantity: 100,
          canonicalUnit: "g",
          optional: false,
        },
      ],
      steps: ["Kok havregryn med vann."],
      source: {
        id: "srcm-test",
        sourceType: "manual_entry",
        title: "Testoppskrift",
        retrievedAt: TS,
      },
      isExampleData: true,
      createdAt: TS,
      updatedAt: TS,
    });

    const ingredientsById = new Map([["ing-mvt-havregryn", havregryn]]);
    const evidenceByIngredientId = new Map([
      [
        "ing-mvt-havregryn",
        matvaretabellenImport.evidence.filter((e) => e.subjectId === "ing-mvt-havregryn"),
      ],
    ]);

    const result = estimateRecipeNutrientsPerServing({
      recipe,
      ingredientsById,
      evidenceByIngredientId,
    });

    // 100 g havregryn ved 1 porsjon ⇒ per-porsjon-verdiene = per-100g-verdiene.
    expect(result.complete).toBe(true);
    expect(result.energyPerServing.kcal?.amountPerServing).toBeCloseTo(369, 5);
    expect(result.energyPerServing.kJ?.amountPerServing).toBeCloseTo(1553.0725, 4);
    expect(result.nutrientsPerServing.g_protein?.gramsPerServing).toBeCloseTo(14.1, 5);
    expect(result.nutrientsPerServing.g_fiber?.gramsPerServing).toBeCloseTo(12, 5);
    expect(result.nutrientsPerServing.g_saturated_fat?.gramsPerServing).toBeCloseTo(1, 5);
    expect(result.nutrientsPerServing.g_sugar?.gramsPerServing).toBeCloseTo(1, 5);
    expect(result.nutrientsPerServing.g_salt?.gramsPerServing).toBeCloseTo(0, 5);
    expect(result.nutrientsPerServing.g_fat?.gramsPerServing).toBeCloseTo(6.7, 5);
    expect(result.nutrientsPerServing.g_carbohydrate?.gramsPerServing).toBeCloseTo(57.2, 5);
  });
});
