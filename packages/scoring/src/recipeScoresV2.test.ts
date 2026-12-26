import { describe, expect, it } from "vitest";
import { EvidenceItem, Ingredient, Recipe, Score } from "@etisk-mat/domain";
import { recipeScoresV2 } from "./recipeScoresV2";

/**
 * Deterministiske enhetstester for `recipeScoresV2` (ADR 0175): den kalorivektede dyrevelferden
 * (`welfare-recipe@2.0.0`) og den felles etikkformelen (`ethics-recipe@2.0.0`).
 *
 * Alle kalorier oppgis EKSPLISITT via kcal-bevis (per_100g). Med 100 g masse per linje er kaloribidraget
 * cᵢ = kcal-verdien, så kaloriandelene er lette å lese av. Animalsk velferdsverdi settes deterministisk
 * med én `wq_*`-delskår (ikke-fisk-kategori renormaliserer til seg selv, så vᵢ = delskårverdien).
 */

const TS = "2026-07-01T00:00:00.000Z";
const SOURCE = {
  id: "src-1",
  sourceType: "manual_entry",
  title: "Testkilde (fixture)",
  retrievedAt: TS,
  retrievalMethod: "manual",
  reliabilityTier: "unknown",
};

function ing(id: string, opts: { category?: string } = {}): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName: id,
    slug: id,
    category: opts.category ?? "grønnsak",
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

let evSeq = 0;
function ev(
  ingredientId: string,
  dimension: string,
  unit: string,
  value: number,
  basis = "per_100g",
  confidence = 0.8,
): EvidenceItem {
  evSeq += 1;
  return EvidenceItem.parse({
    id: `ev-${evSeq}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: `${unit} (${basis})`,
    dimension,
    value,
    valueUnit: unit,
    valueBasis: basis,
    source: SOURCE,
    confidence,
    retrievedAt: TS,
  });
}

/** kcal-bevis (per_100g) for kaloribidraget. */
function kcal(ingredientId: string, kcalPer100g: number): EvidenceItem {
  return ev(ingredientId, "health", "kcal", kcalPer100g);
}

/** Animalsk velferdsdelskår (én wq_*-observasjon → renormalisert velferdsverdi = value). */
function wq(ingredientId: string, unit: string, value: number): EvidenceItem {
  return ev(ingredientId, "welfare", unit, value, "absolute");
}

function gLine(ingredientId: string, grams: number): Record<string, unknown> {
  return {
    ingredientId,
    displayQuantity: grams,
    displayUnit: "g",
    canonicalQuantity: grams,
    canonicalUnit: "g",
    optional: false,
  };
}

function stkLine(ingredientId: string): Record<string, unknown> {
  // stk uten gramPerPiece → uløst masse (ingen kaloriandel kan beregnes).
  return { ingredientId, displayQuantity: 1, displayUnit: "stk", optional: false };
}

function garnishLine(ingredientId: string): Record<string, unknown> {
  // Bevisst mengdeløs garnityr («til dryssing», ADR 0054) → neglisjerbar.
  return { ingredientId, unspecifiedQuantity: true, note: "til dryssing", optional: false };
}

function recipeOf(lines: Record<string, unknown>[]): Recipe {
  return Recipe.parse({
    id: "recipe-1",
    title: "Testoppskrift",
    slug: "testoppskrift",
    servings: 2,
    ingredients: lines,
    steps: ["Bland alt sammen."],
    source: SOURCE,
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

function run(
  lines: Record<string, unknown>[],
  ingredients: Ingredient[],
  evidence: EvidenceItem[],
) {
  const evidenceByIngredientId = new Map<string, EvidenceItem[]>();
  for (const item of evidence) {
    const key = item.subjectId ?? "";
    evidenceByIngredientId.set(key, [...(evidenceByIngredientId.get(key) ?? []), item]);
  }
  return recipeScoresV2(
    {
      recipe: recipeOf(lines),
      ingredientsById: new Map(ingredients.map((i) => [i.id, i] as const)),
      evidenceByIngredientId,
    },
    { computedAt: TS },
  );
}

describe("welfare-recipe@2.0.0 – kalorivektet potensmiddel (ADR 0175)", () => {
  it("1. vegansk oppskrift: dyrevelferd vurdert = nøyaktig 100; etikk bruker 0,30/0,35/0,35", () => {
    const result = run(
      [gLine("a", 100), gLine("b", 100)],
      [ing("a"), ing("b")],
      [
        kcal("a", 50),
        kcal("b", 50),
        ev("a", "health", "g_fiber", 6),
        ev("b", "health", "g_fiber", 6),
        ev("a", "environment", "kg_co2e", 1, "per_kg"),
        ev("b", "environment", "kg_co2e", 1, "per_kg"),
      ],
    );
    expect(result.welfare.applicable).toBe(true);
    expect(result.welfare.assessed).toBe(true);
    if (result.welfare.assessed) {
      expect(() =>
        Score.parse(result.welfare.assessed ? result.welfare.score : null),
      ).not.toThrow();
      expect(result.welfare.score.value).toBe(100);
      expect(result.welfare.score.formulaVersion).toBe("welfare-recipe@2.0.0");
    }
    // Etikk: felles formel med velferdsleddet = 1.
    expect(result.ethics).not.toBeNull();
    const ethics = result.ethics!;
    expect(ethics.formulaVersion).toBe("ethics-recipe@2.0.0");
    const byLabel = new Map(ethics.explanation.factors.map((f) => [f.label, f.weight]));
    expect(byLabel.get("Helse (rett)")).toBeCloseTo(0.3, 6);
    expect(byLabel.get("Miljø (rett)")).toBeCloseTo(0.35, 6);
    expect(byLabel.get("Dyrevelferd (rett)")).toBeCloseTo(0.35, 6);
    // Forklaringen inkluderer dyrevelferdsfaktoren (verdi 100).
    const welfareFactor = ethics.explanation.factors.find((f) => f.label === "Dyrevelferd (rett)");
    expect(welfareFactor?.value).toBe(100);
  });

  it("2. 1 % animalske kalorier med velferd 40 → V ≈ 99,2663", () => {
    const result = run(
      [gLine("plant", 100), gLine("meat", 100)],
      [ing("plant"), ing("meat", { category: "kjøtt" })],
      [kcal("plant", 99), kcal("meat", 1), wq("meat", "wq_health", 40)],
    );
    expect(result.welfare.assessed).toBe(true);
    if (result.welfare.assessed) expect(result.welfare.score.value).toBeCloseTo(99.2663, 3);
  });

  it("3. 10 % animalske kalorier med velferd 40 → V ≈ 92,7842", () => {
    const result = run(
      [gLine("plant", 100), gLine("meat", 100)],
      [ing("plant"), ing("meat", { category: "kjøtt" })],
      [kcal("plant", 90), kcal("meat", 10), wq("meat", "wq_health", 40)],
    );
    expect(result.welfare.assessed).toBe(true);
    if (result.welfare.assessed) expect(result.welfare.score.value).toBeCloseTo(92.7842, 3);
  });

  it("4. mest villfisk + litt smør (49 % plante, 50 % v=80, 1 % v=40) → V ≈ 89,0264", () => {
    const result = run(
      [gLine("plant", 100), gLine("fish", 100), gLine("butter", 100)],
      [
        ing("plant"),
        ing("fish", { category: "kjøtt" }), // kategori pinner velferdsverdien deterministisk
        ing("butter", { category: "meieri" }),
      ],
      [
        kcal("plant", 49),
        kcal("fish", 50),
        kcal("butter", 1),
        wq("fish", "wq_health", 80),
        wq("butter", "wq_health", 40),
      ],
    );
    expect(result.welfare.assessed).toBe(true);
    if (result.welfare.assessed) {
      expect(result.welfare.score.value).toBeCloseTo(89.0264, 3);
      // Den lille smørmengden trekker skåren litt ned, men ikke dramatisk (uten smør ville V ≈ 89,44).
      expect(result.welfare.score.value).toBeLessThan(89.4427);
      expect(result.welfare.score.value).toBeGreaterThan(88.5);
    }
  });

  it("5. to like store animalske bidrag (50 % v=20 + 50 % v=80) → V = 45 (< aritmetisk 50)", () => {
    const result = run(
      [gLine("bad", 100), gLine("good", 100)],
      [ing("bad", { category: "kjøtt" }), ing("good", { category: "kjøtt" })],
      [kcal("bad", 50), kcal("good", 50), wq("bad", "wq_health", 20), wq("good", "wq_health", 80)],
    );
    expect(result.welfare.assessed).toBe(true);
    if (result.welfare.assessed) {
      expect(result.welfare.score.value).toBeCloseTo(45, 6);
      expect(result.welfare.score.value).toBeLessThan(50); // lavere enn aritmetisk gjennomsnitt
    }
  });

  it("6. blandet plante + dyr (50 % plante, 25 % v=20, 25 % v=80) → V ≈ 69,7910", () => {
    const result = run(
      [gLine("plant", 100), gLine("bad", 100), gLine("good", 100)],
      [ing("plant"), ing("bad", { category: "kjøtt" }), ing("good", { category: "kjøtt" })],
      [
        kcal("plant", 50),
        kcal("bad", 25),
        kcal("good", 25),
        wq("bad", "wq_health", 20),
        wq("good", "wq_health", 80),
      ],
    );
    expect(result.welfare.assessed).toBe(true);
    if (result.welfare.assessed) expect(result.welfare.score.value).toBeCloseTo(69.791, 3);
  });

  it("7. invarians: 200 kcal som én linje = to identiske 100 kcal-linjer (streng toleranse)", () => {
    const oneLine = run(
      [gLine("plant", 100), gLine("meat", 200)],
      [ing("plant"), ing("meat", { category: "kjøtt" })],
      [kcal("plant", 100), kcal("meat", 100), wq("meat", "wq_health", 40)],
    );
    const twoLines = run(
      [gLine("plant", 100), gLine("meat", 100), gLine("meat", 100)],
      [ing("plant"), ing("meat", { category: "kjøtt" })],
      [kcal("plant", 100), kcal("meat", 100), wq("meat", "wq_health", 40)],
    );
    const threeLines = run(
      [gLine("plant", 100), gLine("meat", 50), gLine("meat", 50), gLine("meat", 100)],
      [ing("plant"), ing("meat", { category: "kjøtt" })],
      [kcal("plant", 100), kcal("meat", 100), wq("meat", "wq_health", 40)],
    );
    expect(
      oneLine.welfare.assessed && twoLines.welfare.assessed && threeLines.welfare.assessed,
    ).toBe(true);
    if (oneLine.welfare.assessed && twoLines.welfare.assessed && threeLines.welfare.assessed) {
      expect(twoLines.welfare.score.value).toBeCloseTo(oneLine.welfare.score.value, 10);
      expect(threeLines.welfare.score.value).toBeCloseTo(oneLine.welfare.score.value, 10);
      // Confidence er også invariant (kalorivektet, ingen linjeantalls-avhengighet).
      expect(twoLines.welfare.score.confidence).toBeCloseTo(oneLine.welfare.score.confidence, 10);
    }
  });

  it("8. animalske kalorier erstatter plantekalorier (uendret total) → skåren synker", () => {
    const allPlant = run(
      [gLine("p1", 100), gLine("p2", 100)],
      [ing("p1"), ing("p2")],
      [kcal("p1", 100), kcal("p2", 100)],
    );
    const halfAnimal = run(
      [gLine("p1", 100), gLine("meat", 100)],
      [ing("p1"), ing("meat", { category: "kjøtt" })],
      [kcal("p1", 100), kcal("meat", 100), wq("meat", "wq_health", 40)],
    );
    expect(allPlant.welfare.assessed && halfAnimal.welfare.assessed).toBe(true);
    if (allPlant.welfare.assessed && halfAnimal.welfare.assessed) {
      expect(allPlant.welfare.score.value).toBe(100);
      expect(halfAnimal.welfare.score.value).toBeLessThan(allPlant.welfare.score.value);
    }
  });

  it("9. manglende animalsk velferd → ingen tallverdi, ingen etikk, riktig id, ingen falsk cap/100", () => {
    const result = run(
      [gLine("plant", 100), gLine("dairy", 100)],
      [ing("plant"), ing("dairy", { category: "meieri" })],
      [
        kcal("plant", 100),
        kcal("dairy", 100),
        ev("plant", "health", "g_fiber", 6),
        ev("dairy", "health", "g_protein", 3),
        ev("plant", "environment", "kg_co2e", 1, "per_kg"),
        ev("dairy", "environment", "kg_co2e", 3, "per_kg"),
      ],
    );
    expect(result.welfare.applicable).toBe(true);
    expect(result.welfare.assessed).toBe(false);
    if (!result.welfare.assessed) {
      expect(result.welfare.kind).toBe("unassessed_missing_welfare");
      expect(result.welfare.unassessedIngredientIds).toContain("dairy");
      expect(result.welfare.reason).toMatch(/ikke vurdert/);
    }
    // Ingen endelig etikkskår (aldri planteformelen), ingen veto, ingen gulv-verdi/100.
    expect(result.ethics).toBeNull();
    expect(result.ethicsUnavailableReason).toMatch(/dyrevelferd/i);
    expect(result.ethicsVetoes).toEqual([]);
  });

  it("9b. blandet rett: kritisk velferdsflagg bevares som veto selv om en ANNEN animalsk linje er uvurdert", () => {
    // Kjøtt med kritisk velferd (wq_slaughter 10) + meieri uten velferdsdata. Rettens velferd er «Ikke
    // vurdert» (meieriet mangler data), men det kritiske velferdsfunnet på kjøttet må fortsatt nå
    // publiserings-gaten som veto (ADR 0175, Codex P2) – ellers forsvinner det bak datahullet.
    const result = run(
      [gLine("meat", 100), gLine("dairy", 100)],
      [ing("meat", { category: "kjøtt" }), ing("dairy", { category: "meieri" })],
      [kcal("meat", 100), kcal("dairy", 100), wq("meat", "wq_slaughter", 10)],
    );
    expect(result.welfare.assessed).toBe(false);
    if (!result.welfare.assessed) {
      expect(result.welfare.kind).toBe("unassessed_missing_welfare");
      expect(result.welfare.unassessedIngredientIds).toContain("dairy");
    }
    // Vetoet fra kjøttets kritiske flagg overlever den uvurderte tilstanden.
    expect(result.ethicsVetoes).toHaveLength(1);
    expect(result.ethicsVetoes[0]!.ingredientId).toBe("meat");
    expect(result.ethicsVetoes[0]!.vetoReasons[0]).toContain("meat");
    // Fortsatt ingen endelig etikkskår (dyrevelferd ikke vurdert).
    expect(result.ethics).toBeNull();
  });

  it("10. manglende kaloridata for animalsk ingrediens → ingen tallverdi, tydelig årsak", () => {
    const result = run(
      [gLine("plant", 100), gLine("meat", 100)],
      [ing("plant"), ing("meat", { category: "kjøtt" })],
      [
        kcal("plant", 100), // meat mangler kcal med vilje
        wq("meat", "wq_health", 80),
        ev("plant", "environment", "kg_co2e", 1, "per_kg"),
        ev("meat", "environment", "kg_co2e", 3, "per_kg"),
      ],
    );
    expect(result.welfare.assessed).toBe(false);
    if (!result.welfare.assessed) {
      expect(result.welfare.kind).toBe("unassessed_missing_calories");
      expect(result.welfare.unassessedIngredientIds).toContain("meat");
      expect(result.welfare.reason).toMatch(/kaloridata/);
      // Manglende kaloridata skal ikke antas å være null kalorier.
      expect(result.welfare.reason).toMatch(/ikke som null kalorier/);
    }
    expect(result.ethics).toBeNull();
  });

  it("11. manglende kaloridata for planteingrediens → konservativ verdi, senket confidence, caveat", () => {
    // meat 100 kcal (v=80), plante uten kcal. Planten holdes utenfor nevneren → V = 80 (animalsk alene).
    const conservative = run(
      [gLine("meat", 100), gLine("plant", 100)],
      [ing("meat", { category: "kjøtt" }), ing("plant")],
      [kcal("meat", 100), wq("meat", "wq_health", 80), ev("plant", "health", "g_fiber", 6)],
    );
    // Til sammenligning: samme rett DER planten har kcal → planten løfter skåren (89,44 > 80).
    const withPlantKcal = run(
      [gLine("meat", 100), gLine("plant", 100)],
      [ing("meat", { category: "kjøtt" }), ing("plant")],
      [
        kcal("meat", 100),
        kcal("plant", 100),
        wq("meat", "wq_health", 80),
        ev("plant", "health", "g_fiber", 6),
      ],
    );
    expect(conservative.welfare.assessed && withPlantKcal.welfare.assessed).toBe(true);
    if (conservative.welfare.assessed && withPlantKcal.welfare.assessed) {
      expect(conservative.welfare.score.value).toBeCloseTo(80, 5); // konservativt (animalsk alene)
      expect(conservative.welfare.score.value).toBeLessThan(withPlantKcal.welfare.score.value);
      // Senket confidence (kalori-dekning < 100 %).
      expect(conservative.welfare.score.confidence).toBeLessThan(
        withPlantKcal.welfare.score.confidence,
      );
      expect(conservative.welfare.score.explanation.caveats.join(" ")).toMatch(/utenfor nevneren/);
    }
  });

  it("12. caps og vetoer videreført: velferd < 20 → etikktak 25 + veto; miljø < 15 → etikktak 30", () => {
    // Velferds-cap: 100 % animalsk med velferd 10 (< 20) → rett-velferd 10, etikk ≤ 25, veto med id.
    const welfareCap = run(
      [gLine("meat", 100)],
      [ing("meat", { category: "kjøtt" })],
      [
        kcal("meat", 100),
        ev("meat", "health", "g_fiber", 4),
        ev("meat", "environment", "kg_co2e", 3, "per_kg"),
        wq("meat", "wq_slaughter", 10), // < 20 → kritisk flagg
      ],
    );
    expect(welfareCap.welfare.assessed).toBe(true);
    if (welfareCap.welfare.assessed) expect(welfareCap.welfare.score.value).toBeCloseTo(10, 5);
    expect(welfareCap.ethics).not.toBeNull();
    expect(welfareCap.ethics!.value).toBeLessThanOrEqual(25);
    expect(welfareCap.ethicsVetoes).toHaveLength(1);
    expect(welfareCap.ethicsVetoes[0]!.ingredientId).toBe("meat");
    expect(welfareCap.ethicsVetoes[0]!.vetoReasons[0]).toContain("meat");

    // Miljø-cap: vegansk rett med svært høyt klimaavtrykk (miljø < 15) → etikktak 30 (ingen velferds-cap).
    const envCap = run(
      [gLine("plant", 100)],
      [ing("plant")],
      [
        kcal("plant", 100),
        ev("plant", "health", "g_fiber", 6),
        ev("plant", "environment", "kg_co2e", 25, "per_kg"),
      ],
    );
    expect(envCap.environment).not.toBeNull();
    expect(envCap.environment!.value).toBeLessThan(15);
    expect(envCap.ethics).not.toBeNull();
    expect(envCap.ethics!.value).toBeLessThanOrEqual(30);
    expect(envCap.ethics!.explanation.caveats.join(" ")).toMatch(/Miljø .* tak 30/);
  });

  it("13. fiskemodellen: streng føre-var teller som en faktisk, men lavkonfidens, vurdering", () => {
    // Fisk uten wq_*-bevis → welfare@1.0.0 antar lav velferd (20), confidence 0. Fisk skåres ALLTID.
    const result = run(
      [gLine("fish", 100)],
      [ing("fish", { category: "fisk_skalldyr" })],
      [kcal("fish", 100), ev("fish", "environment", "kg_co2e", 3, "per_kg")],
    );
    expect(result.welfare.applicable).toBe(true);
    expect(result.welfare.assessed).toBe(true); // en vurdering, ikke et datahull
    if (result.welfare.assessed) {
      expect(result.welfare.kind).toBe("animal");
      // 100 % fisk med velferdsverdi 20 → V = 100·(√0,2)² = 20.
      expect(result.welfare.score.value).toBeCloseTo(20, 5);
      // Lav confidence (den strenge antakelsen er ikke bevis).
      expect(result.welfare.score.confidence).toBeLessThan(0.1);
    }
  });
});

describe("recipeScoresV2 – øvrige egenskaper", () => {
  it("animalsk ingrediens med ULØST masse (stk uten standardvekt) → ikke vurdert (missing_calories)", () => {
    const result = run(
      [gLine("plant", 100), stkLine("egg")],
      [ing("plant"), ing("egg", { category: "egg" })],
      [kcal("plant", 100), kcal("egg", 140), wq("egg", "wq_health", 60)],
    );
    // Egget har velferds- og kcal-bevis, men uløst masse → ingen kaloriandel → «Ikke vurdert».
    expect(result.welfare.assessed).toBe(false);
    if (!result.welfare.assessed) {
      expect(result.welfare.kind).toBe("unassessed_missing_calories");
      expect(result.welfare.unassessedIngredientIds).toContain("egg");
    }
  });

  it.each([
    ["uten notat", {}],
    ["valgfri", { optional: true }],
    ["med et notat som ikke sier at den er pynt", { note: "kinesisk bbq-svin" }],
  ])("en animalsk hovedingrediens uten mengde, %s → ikke vurdert (#714)", (_name, extra) => {
    const result = run(
      [
        gLine("plant", 100),
        { ingredientId: "egg", unspecifiedQuantity: true, optional: false, ...extra },
      ],
      [ing("plant"), ing("egg", { category: "egg" })],
      [kcal("plant", 100), kcal("egg", 140), wq("egg", "wq_health", 60)],
    );
    expect(result.welfare.kind).toBe("unassessed_missing_calories");
    expect(result.ethics).toBeNull();
  });

  it.each(["til steking; eller margarin", "Til pynt", "en klype", "til brødskiven", "etter smak"])(
    "en animalsk linje uten mengde med notatet «%s» er neglisjerbar",
    (note) => {
      const result = run(
        [gLine("plant", 100), { ...garnishLine("smor"), note }],
        [ing("plant"), ing("smor", { category: "meieri" })],
        [kcal("plant", 100)],
      );
      expect(result.welfare.assessed).toBe(true);
    },
  );

  it("neglisjerbar animalsk garnityr (mengdeløs «til dryssing») blokkerer ikke – rett skåres ~plantebasert", () => {
    // Plantebasert rett + ost «til dryssing» uten mengde: garnityret er neglisjerbart og holdes utenfor,
    // så retten får en vurdert velferd 100 (ikke «Ikke vurdert» pga. den mengdeløse animalske linjen).
    const result = run(
      [gLine("plant", 100), garnishLine("cheese")],
      [ing("plant"), ing("cheese", { category: "meieri" })],
      [kcal("plant", 100)],
    );
    expect(result.welfare.assessed).toBe(true);
    if (result.welfare.assessed) {
      expect(result.welfare.score.value).toBe(100);
      expect(result.welfare.score.explanation.caveats.join(" ")).toMatch(/garnityr/);
      expect(result.welfare.score.explanation.summary).not.toMatch(/: helt plantebasert/);
    }
  });

  // Animalske varer i andre kategorier (#714). Regelen «uten velferdsdata → ikke vurdert» står i
  // docs/scoring/recipe-aggregation-2.0.0.md.
  it.each([
    ["Honning", "tørrvarer_bakevarer"],
    ["Majones", "sauser_smakstilsetninger"],
    ["Pesto", "sauser_smakstilsetninger"],
  ])("planter + %s: dyrevelferd er ikke vurdert og etikk uteblir", (name, category) => {
    const extra = { ...ing("extra", { category }), canonicalName: name };
    const result = run(
      [gLine("plant", 100), gLine("extra", 5)],
      [ing("plant"), extra],
      [kcal("plant", 100), kcal("extra", 300)],
    );
    expect(result.welfare.kind).toBe("unassessed_missing_welfare");
    if (result.welfare.kind === "unassessed_missing_welfare") {
      expect(result.welfare.unassessedIngredientIds).toEqual(["extra"]);
      expect(result.welfare.reason).toContain(name);
    }
    expect(result.ethics).toBeNull();
  });

  it("planter + loff: 100 regnet uten melk og egg, men aldri omtalt som helt plantebasert", () => {
    const loff = { ...ing("loff", { category: "korn" }), canonicalName: "Loff" };
    const result = run([gLine("plant", 100), gLine("loff", 50)], [ing("plant"), loff], []);
    expect(result.welfare.kind).toBe("vegan");
    if (result.welfare.assessed) {
      expect(result.welfare.score.value).toBe(100);
      const { summary, caveats } = result.welfare.score.explanation;
      expect(summary).toContain("regnet med loff uten melk og egg");
      expect(`${summary} ${caveats.join(" ")}`).not.toMatch(/helt plantebasert rett(?! får)/i);
    }
  });

  it("etikk uten helse/miljø-grunnlag: null med forklaring (retten holdes ikke tilbake)", () => {
    const result = run([gLine("a", 100)], [ing("a")], []);
    expect(result.health).toBeNull();
    expect(result.environment).toBeNull();
    expect(result.ethics).toBeNull();
    expect(result.ethicsUnavailableReason).toContain("mangler datagrunnlag");
    // Vegansk velferd trenger ikke kaloridata for å fastslås.
    expect(result.welfare.assessed).toBe(true);
    if (result.welfare.assessed) expect(result.welfare.score.value).toBe(100);
  });

  it("isExampleData smitter fra ingrediensene til rettens dyrevelferdsskår", () => {
    const realRecipe = Recipe.parse({
      id: "recipe-1",
      title: "Testoppskrift",
      slug: "testoppskrift",
      servings: 2,
      ingredients: [gLine("meat", 100)],
      steps: ["Stek."],
      source: SOURCE,
      isExampleData: false,
      createdAt: TS,
      updatedAt: TS,
    });
    const evidence = new Map<string, EvidenceItem[]>([
      ["meat", [kcal("meat", 100), wq("meat", "wq_health", 80)]],
    ]);
    const result = recipeScoresV2(
      {
        recipe: realRecipe,
        ingredientsById: new Map([["meat", ing("meat", { category: "kjøtt" })]]),
        evidenceByIngredientId: evidence,
      },
      { computedAt: TS },
    );
    expect(result.welfare.assessed).toBe(true);
    if (result.welfare.assessed) {
      expect(result.welfare.score.isExampleData).toBe(true);
      expect(result.welfare.score.explanation.caveats.some((c) => c.includes("Eksempeldata"))).toBe(
        true,
      );
    }
  });
});
