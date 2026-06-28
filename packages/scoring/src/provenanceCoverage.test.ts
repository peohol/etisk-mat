import { describe, expect, it } from "vitest";
import { AttributeProvenance, Ingredient, Recipe } from "@etisk-mat/domain";
import { assessMassProvenanceCoverage, recipeLineCanonicalQuantityAttribute } from "./index";

const TS = "2026-06-01T00:00:00.000Z";

const SOURCE = {
  id: "src-1",
  sourceType: "manual_entry",
  title: "Testkilde (fixture)",
  retrievedAt: TS,
  retrievalMethod: "manual",
  reliabilityTier: "unknown",
};

function ing(
  id: string,
  opts: {
    density?: number;
    gramPerPiece?: number;
    gramPerCountedUnit?: Record<string, number>;
  } = {},
): Ingredient {
  return Ingredient.parse({
    id,
    canonicalName: id,
    slug: id,
    category: "annet",
    ...(opts.density !== undefined ? { densityGramPerMl: opts.density } : {}),
    ...(opts.gramPerPiece !== undefined ? { gramPerPiece: opts.gramPerPiece } : {}),
    ...(opts.gramPerCountedUnit !== undefined
      ? { gramPerCountedUnit: opts.gramPerCountedUnit }
      : {}),
    evidenceIds: [],
    isExampleData: true,
    createdAt: TS,
    updatedAt: TS,
  });
}

function line(opts: {
  id: string;
  displayUnit: "g" | "ml" | "ts" | "ss" | "stk";
  // Valgfrie for en telt `stk`-linje uten kanonisk masse (ADR 0029/0099): da utleder masselaget massen
  // fra standardvekt (gramPerPiece/gramPerCountedUnit) i stedet.
  canonicalUnit?: "g" | "ml";
  canonicalQuantity?: number;
  displayQuantity?: number;
  countedUnit?: string;
}): Record<string, unknown> {
  return {
    ingredientId: opts.id,
    displayQuantity: opts.displayQuantity ?? opts.canonicalQuantity,
    displayUnit: opts.displayUnit,
    ...(opts.canonicalQuantity !== undefined ? { canonicalQuantity: opts.canonicalQuantity } : {}),
    ...(opts.canonicalUnit !== undefined ? { canonicalUnit: opts.canonicalUnit } : {}),
    ...(opts.countedUnit !== undefined ? { countedUnit: opts.countedUnit } : {}),
    optional: false,
  };
}

/** En gyldig AttributeProvenance-post (med ett bevis, slik refine krever). `value` er valgfri. */
function ap(
  subjectType: "ingredient" | "recipe",
  subjectId: string,
  attribute: string,
  value?: number,
): AttributeProvenance {
  return AttributeProvenance.parse({
    id: `ap-${subjectId}-${attribute}`,
    subjectType,
    subjectId,
    attribute,
    ...(value !== undefined ? { value, valueUnit: "x" } : {}),
    evidenceIds: ["ev-x"],
    confidence: 0.8,
    createdAt: TS,
  });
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
  provenance: AttributeProvenance[],
) {
  const ingredientsById = new Map(ingredients.map((i) => [i.id, i] as const));
  return assessMassProvenanceCoverage({
    recipe: recipeOf(lines),
    ingredientsById,
    attributeProvenance: provenance,
  });
}

describe("assessMassProvenanceCoverage", () => {
  it("direkte g-måling krever ingen provenance og er publiserbar", () => {
    const r = run(
      [line({ id: "a", displayUnit: "g", canonicalUnit: "g", canonicalQuantity: 200 })],
      [ing("a")],
      [],
    );
    expect(r.publishable).toBe(true);
    expect(r.linesRequiringProvenance).toBe(0);
    expect(r.coveredLines).toBe(1);
    expect(r.perLine[0]?.requiredFacts).toHaveLength(0);
  });

  it("ml-linje krever densityGramPerMl-provenance", () => {
    const lines = [
      line({ id: "a", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 }),
    ];

    const without = run(lines, [ing("a", { density: 1.0 })], []);
    expect(without.publishable).toBe(false);
    expect(without.linesRequiringProvenance).toBe(1);
    expect(without.uncovered).toHaveLength(1);
    expect(without.caveats.some((c) => c.includes("Ikke publiserbar"))).toBe(true);

    const withProv = run(
      lines,
      [ing("a", { density: 1.0 })],
      [ap("ingredient", "a", "densityGramPerMl")],
    );
    expect(withProv.publishable).toBe(true);
    expect(withProv.perLine[0]?.covered).toBe(true);
  });

  it("telt stk-linje uten kanonisk masse krever ingen masse-faktatall og blokkerer ikke (ADR 0029)", () => {
    const countLine: Record<string, unknown> = {
      ingredientId: "kapsel",
      displayQuantity: 3,
      displayUnit: "stk",
      optional: false,
    };
    const r = run([countLine], [ing("kapsel")], []);
    expect(r.publishable).toBe(true);
    expect(r.linesRequiringProvenance).toBe(0);
    expect(r.perLine[0]?.requiredFacts).toHaveLength(0);
    expect(r.perLine[0]?.covered).toBe(true);
    expect(r.perLine[0]?.canonicalUnit).toBeUndefined();
  });

  it("stk→g dekkes av gramPerPiece-provenance (vei 1)", () => {
    const lines = [
      line({
        id: "a",
        displayUnit: "stk",
        canonicalUnit: "g",
        canonicalQuantity: 120,
        displayQuantity: 2,
      }),
    ];

    const without = run(lines, [ing("a", { gramPerPiece: 60 })], []);
    expect(without.publishable).toBe(false);

    const withProv = run(
      lines,
      [ing("a", { gramPerPiece: 60 })],
      [ap("ingredient", "a", "gramPerPiece")],
    );
    expect(withProv.publishable).toBe(true);
    expect(withProv.perLine[0]?.requiredFacts[0]?.covered).toBe(true);
  });

  it("stk→g dekkes av eksplisitt canonicalQuantity-provenance uten gramPerPiece (vei 2)", () => {
    const lines = [
      line({
        id: "a",
        displayUnit: "stk",
        canonicalUnit: "g",
        canonicalQuantity: 50,
        displayQuantity: 1,
      }),
    ];
    const attr = recipeLineCanonicalQuantityAttribute(0);

    const withProv = run(lines, [ing("a")], [ap("recipe", "recipe-1", attr)]);
    expect(withProv.publishable).toBe(true);
    expect(withProv.perLine[0]?.covered).toBe(true);
  });

  it("telt delenhet (countedUnit) dekkes IKKE av gramPerPiece, bare av eksplisitt canonicalQuantity (ADR 0099)", () => {
    const lines = [
      line({
        id: "hvitlok",
        displayUnit: "stk",
        canonicalUnit: "g",
        canonicalQuantity: 6,
        displayQuantity: 2,
        countedUnit: "fedd",
      }),
    ];
    // gramPerPiece (hele løken, 45 g) er belagt – men gjelder ikke en delenhet, så masselaget bruker
    // den ikke og gaten godtar den ikke (ellers ville hel-vare-provenance dekket en uvurdert masse).
    const viaPiece = run(
      lines,
      [ing("hvitlok", { gramPerPiece: 45 })],
      [ap("ingredient", "hvitlok", "gramPerPiece")],
    );
    expect(viaPiece.publishable).toBe(false);
    expect(viaPiece.perLine[0]?.requiredFacts[0]?.covered).toBe(false);

    // Eksplisitt canonicalQuantity-provenance på selve linjen dekker (den massen masselaget faktisk bruker).
    const viaQty = run(
      lines,
      [ing("hvitlok", { gramPerPiece: 45 })],
      [ap("recipe", "recipe-1", recipeLineCanonicalQuantityAttribute(0))],
    );
    expect(viaQty.publishable).toBe(true);
  });

  it("utledet delenhet-linje (uten eksplisitt masse) KREVER gramPerCountedUnit-provenance (ADR 0123, Codex P2)", () => {
    // «2 fedd» UTEN canonicalQuantity → masselaget utleder 2 × gramPerCountedUnit.fedd. Gaten må kreve
    // provenance for den standardvekten – ellers publiseres en uprovenansert masse.
    const lines = [
      line({ id: "hvitlok", displayUnit: "stk", displayQuantity: 2, countedUnit: "fedd" }),
    ];
    const ingredient = ing("hvitlok", { gramPerPiece: 45, gramPerCountedUnit: { fedd: 3 } });

    // Uten provenance for delenhet-vekten → IKKE publiserbar (selv om verdien finnes).
    const noProv = run(lines, [ingredient], []);
    expect(noProv.publishable).toBe(false);
    expect(noProv.perLine[0]?.requiredFacts[0]?.covered).toBe(false);

    // Med kildebelagt gramPerCountedUnit.fedd → dekket.
    const withProv = run(
      lines,
      [ingredient],
      [ap("ingredient", "hvitlok", "gramPerCountedUnit.fedd", 3)],
    );
    expect(withProv.publishable).toBe(true);

    // gramPerPiece (hel vare) dekker ALDRI en delenhet.
    const viaPiece = run(lines, [ingredient], [ap("ingredient", "hvitlok", "gramPerPiece", 45)]);
    expect(viaPiece.publishable).toBe(false);
  });

  it("eksplisitt delenhet-masse krever LINJE-provenance, ikke gramPerCountedUnit (Codex P2)", () => {
    // «1 fedd» med eksplisitt canonicalQuantity 2 → masselaget bruker 2 g, IKKE standardvekten (3 g).
    const lines = [
      line({
        id: "hvitlok",
        displayUnit: "stk",
        canonicalUnit: "g",
        canonicalQuantity: 2,
        displayQuantity: 1,
        countedUnit: "fedd",
      }),
    ];
    const ingredient = ing("hvitlok", { gramPerCountedUnit: { fedd: 3 } });

    // Kun standardvekt-provenance (3 g) dekker IKKE den eksplisitte 2 g-massen.
    const viaStandard = run(
      lines,
      [ingredient],
      [ap("ingredient", "hvitlok", "gramPerCountedUnit.fedd", 3)],
    );
    expect(viaStandard.publishable).toBe(false);

    // Provenance for linjens eksplisitte canonicalQuantity dekker.
    const viaQty = run(
      lines,
      [ingredient],
      [ap("recipe", "recipe-1", recipeLineCanonicalQuantityAttribute(0))],
    );
    expect(viaQty.publishable).toBe(true);
  });

  it("delenhet-linje uten standardvekt OG uten eksplisitt masse → ingen massekrav (ingen massebidrag)", () => {
    const lines = [
      line({ id: "hvitlok", displayUnit: "stk", displayQuantity: 2, countedUnit: "fedd" }),
    ];
    // Ingen gramPerCountedUnit, ingen canonicalQuantity → masselaget gir ingen masse, gaten krever ingenting.
    const result = run(lines, [ing("hvitlok", { gramPerPiece: 45 })], []);
    expect(result.publishable).toBe(true);
    expect(result.perLine[0]?.requiredFacts).toHaveLength(0);
  });

  it("stk→ml krever både densityGramPerMl og eksplisitt stk-volum-mengde (vei 3)", () => {
    const lines = [
      line({
        id: "a",
        displayUnit: "stk",
        canonicalUnit: "ml",
        canonicalQuantity: 50,
        displayQuantity: 1,
      }),
    ];
    const attr = recipeLineCanonicalQuantityAttribute(0);

    // begge faktatall dekket → publiserbar
    const both = run(
      lines,
      [ing("a", { density: 1.0 })],
      [ap("ingredient", "a", "densityGramPerMl"), ap("recipe", "recipe-1", attr)],
    );
    expect(both.publishable).toBe(true);
    expect(both.perLine[0]?.requiredFacts).toHaveLength(2);

    // mangler densityGramPerMl → ikke publiserbar (kravet om tetthet)
    const noDensity = run(lines, [ing("a", { density: 1.0 })], [ap("recipe", "recipe-1", attr)]);
    expect(noDensity.publishable).toBe(false);
    const densityFact = noDensity.perLine[0]?.requiredFacts.find((f) =>
      f.description.includes("densityGramPerMl"),
    );
    expect(densityFact?.covered).toBe(false);

    // mangler stk-volum-mengde → ikke publiserbar
    const noQty = run(
      lines,
      [ing("a", { density: 1.0 })],
      [ap("ingredient", "a", "densityGramPerMl")],
    );
    expect(noQty.publishable).toBe(false);
  });

  it("ukjent ingrediens gir unknownIngredient og ikke publiserbar (kaster ikke)", () => {
    const r = run(
      [line({ id: "ukjent", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 })],
      [],
      [],
    );
    expect(r.publishable).toBe(false);
    expect(r.perLine[0]?.unknownIngredient).toBe(true);
    expect(r.uncovered).toHaveLength(1);
    expect(r.caveats.some((c) => c.includes("mangler ingrediensdata"))).toBe(true);
  });

  it("én udekket linje gjør hele oppskriften ikke publiserbar", () => {
    const lines = [
      line({ id: "a", displayUnit: "g", canonicalUnit: "g", canonicalQuantity: 100 }), // ingen krav
      line({ id: "b", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 }), // krever density
    ];
    const r = run(lines, [ing("a"), ing("b", { density: 1.0 })], []);
    expect(r.totalLines).toBe(2);
    expect(r.linesRequiringProvenance).toBe(1);
    expect(r.coveredLines).toBe(1); // a dekket (ingen krav), b udekket
    expect(r.publishable).toBe(false);

    const r2 = run(
      lines,
      [ing("a"), ing("b", { density: 1.0 })],
      [ap("ingredient", "b", "densityGramPerMl")],
    );
    expect(r2.publishable).toBe(true);
    expect(r2.coveredLines).toBe(2);
  });

  it("density-provenance uten at verdien er satt gir ingen falsk positiv", () => {
    const lines = [
      line({ id: "a", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 }),
    ];
    // ingrediens UTEN densityGramPerMl, men med en density-provenance-post → mass-laget kan ikke
    // konvertere ml→g → faktatallet er ikke dekket → ikke publiserbar.
    const r = run(lines, [ing("a")], [ap("ingredient", "a", "densityGramPerMl")]);
    expect(r.publishable).toBe(false);
    expect(r.perLine[0]?.requiredFacts[0]?.covered).toBe(false);
  });

  it("stk→g: gramPerPiece-provenance uten verdi dekker ikke, men canonicalQuantity gjør det", () => {
    const lines = [
      line({
        id: "a",
        displayUnit: "stk",
        canonicalUnit: "g",
        canonicalQuantity: 50,
        displayQuantity: 1,
      }),
    ];
    // gramPerPiece-provenance, men ingrediensen mangler selve gramPerPiece-verdien → ikke dekket.
    const onlyPieceProv = run(lines, [ing("a")], [ap("ingredient", "a", "gramPerPiece")]);
    expect(onlyPieceProv.publishable).toBe(false);

    // eksplisitt linje-canonicalQuantity har alltid en verdi → dekker.
    const viaQty = run(
      lines,
      [ing("a")],
      [ap("recipe", "recipe-1", recipeLineCanonicalQuantityAttribute(0))],
    );
    expect(viaQty.publishable).toBe(true);
  });

  it("density-provenance: matchende value dekker, feil value gjør ikke (value-konsistens)", () => {
    const lines = [
      line({ id: "a", displayUnit: "ml", canonicalUnit: "ml", canonicalQuantity: 100 }),
    ];
    const ingredient = ing("a", { density: 1.03 });

    const match = run(lines, [ingredient], [ap("ingredient", "a", "densityGramPerMl", 1.03)]);
    expect(match.publishable).toBe(true);

    const mismatch = run(lines, [ingredient], [ap("ingredient", "a", "densityGramPerMl", 2.0)]);
    expect(mismatch.publishable).toBe(false);
    expect(mismatch.perLine[0]?.requiredFacts[0]?.covered).toBe(false);

    // uten value på posten: tilstedeværelse holder (kan ikke sjekke konsistens)
    const presenceOnly = run(lines, [ingredient], [ap("ingredient", "a", "densityGramPerMl")]);
    expect(presenceOnly.publishable).toBe(true);
  });

  it("stk→g: eksplisitt canonicalQuantity-provenance med feil value dekker ikke", () => {
    const lines = [
      line({
        id: "a",
        displayUnit: "stk",
        canonicalUnit: "g",
        canonicalQuantity: 50,
        displayQuantity: 1,
      }),
    ];
    const attr = recipeLineCanonicalQuantityAttribute(0);

    const wrong = run(lines, [ing("a")], [ap("recipe", "recipe-1", attr, 999)]);
    expect(wrong.publishable).toBe(false);

    const right = run(lines, [ing("a")], [ap("recipe", "recipe-1", attr, 50)]);
    expect(right.publishable).toBe(true);
  });

  it("attributt-konvensjon for linje-canonicalQuantity er stabil", () => {
    expect(recipeLineCanonicalQuantityAttribute(0)).toBe("ingredients[0].canonicalQuantity");
    expect(recipeLineCanonicalQuantityAttribute(3)).toBe("ingredients[3].canonicalQuantity");
  });
});
