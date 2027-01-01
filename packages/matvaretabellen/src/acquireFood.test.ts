import { describe, expect, it } from "vitest";
import {
  buildAcquiredRow,
  findSelectionCollision,
  inferCategory,
  mergeSourceCodes,
  proposeSelection,
  rowSourceIds,
  slugify,
} from "./acquireFood";
import { REQUIRED_CONSTITUENT_IDS } from "./nutrientMapping";
import { computeSnapshotHash } from "./snapshotHash";
import { SnapshotRow } from "./rawSchema";
import type { ApiFood } from "./api";
import type { IngredientSelection } from "./mapFood";
import { resolvePortionMassFacts } from "./mapFood";

const RETRIEVED_AT = "2026-06-14T10:00:00.000Z";

/** Minimal, men komplett API-matvare: alle mappede konstituenter + energi/kalorier (+ valgfrie ekstra). */
function buildApiFood(overrides: Partial<ApiFood> = {}): ApiFood {
  const constituents = [
    // Bevisst usortert. Påkrevde makroer + valgfrie (Sukker→tilsatt sukker, Fe→jern) + én umappet
    // ("Vann") for å vise at vi sorterer, tar med valgfrie som finnes, og filtrerer bort umappede.
    { nutrientId: "Protein", sourceId: "S1", quantity: 1.1, unit: "g" },
    { nutrientId: "NaCl", sourceId: "S1", quantity: 0.05, unit: "g" },
    { nutrientId: "Fett", sourceId: "S1", quantity: 0.2, unit: "g" },
    { nutrientId: "Mettet", sourceId: "S1", quantity: 0.03, unit: "g" },
    { nutrientId: "Karbo", sourceId: "S1", quantity: 9.6, unit: "g" },
    { nutrientId: "Mono+Di", sourceId: "S1", quantity: 4.7, unit: "g" },
    { nutrientId: "Fiber", sourceId: "S1", quantity: 2.8, unit: "g" },
    { nutrientId: "Sukker", sourceId: "S1", quantity: 0.0, unit: "g" }, // valgfri: tilsatt sukker
    { nutrientId: "Fe", sourceId: "S1", quantity: 0.4, unit: "mg" }, // valgfri: jern
    { nutrientId: "Vann", sourceId: "S1", quantity: 85, unit: "g" }, // umappet – skal droppes
  ];
  return {
    foodId: "06.999",
    foodGroupId: "06.1",
    foodName: "Testvare, rå",
    energy: { sourceId: "S1", quantity: 180, unit: "kJ" },
    calories: { sourceId: "S1", quantity: 43, unit: "kcal" },
    constituents,
    ...overrides,
  };
}

describe("buildAcquiredRow", () => {
  it("bygger en gyldig SnapshotRow med reproduserbar hash og bare de mappede konstituentene", () => {
    const row = buildAcquiredRow(buildApiFood(), RETRIEVED_AT);

    // Gyldig mot domeneskjemaet (kaster ellers).
    expect(() => SnapshotRow.parse(row)).not.toThrow();

    // Påkrevde makroer + de valgfrie som finnes (Sukker, Fe). Umappet «Vann» er filtrert bort.
    expect(row.raw.constituents).toHaveLength(REQUIRED_CONSTITUENT_IDS.length + 2);
    const ids = row.raw.constituents.map((c) => c.nutrientId);
    expect(ids).toContain("Sukker"); // valgfri: tilsatt sukker tas nå med
    expect(ids).toContain("Fe"); // valgfri: jern tas med
    expect(ids).not.toContain("Vann"); // umappet droppes
    expect([...ids].sort((a, b) => a.localeCompare(b))).toEqual(ids); // sortert

    // Hashen er reproduserbar fra raw (kjernen i provenansen).
    expect(row.snapshotHash).toBe(computeSnapshotHash(row.raw));
    expect(row.retrievedAt).toBe(RETRIEVED_AT);
  });

  it("tar med porsjonsmål når de finnes, og utelater feltet ellers", () => {
    const withPortions = buildAcquiredRow(
      buildApiFood({
        portions: [{ portionName: "dl", portionUnit: "dl", quantity: 55, unit: "g" }],
      }),
      RETRIEVED_AT,
    );
    expect(withPortions.portions).toHaveLength(1);
    expect(withPortions.portions?.[0]?.quantity).toBe(55);

    const withoutPortions = buildAcquiredRow(buildApiFood(), RETRIEVED_AT);
    expect(withoutPortions.portions).toBeUndefined();
  });

  it("godtar porsjonsmål uten enhet, som «glass (stort)» for drikke, og regner vekten av desiliteren", () => {
    const row = buildAcquiredRow(
      buildApiFood({
        portions: [
          { portionName: "glass (stort)", portionUnit: "", quantity: 320, unit: "g" },
          { portionName: "desiliter", portionUnit: "dl", quantity: 100, unit: "g" },
        ],
      }),
      RETRIEVED_AT,
    );
    expect(row.portions).toHaveLength(2);
    expect(resolvePortionMassFacts(row.portions)).toMatchObject([
      { field: "densityGramPerMl", value: 1 },
    ]);
  });

  it("kaster hvis en mappet konstituent mangler", () => {
    const missingNaCl = buildApiFood({
      constituents: [
        { nutrientId: "Protein", sourceId: "S1", quantity: 1.1, unit: "g" },
        { nutrientId: "Fett", sourceId: "S1", quantity: 0.2, unit: "g" },
        { nutrientId: "Karbo", sourceId: "S1", quantity: 9.6, unit: "g" },
        { nutrientId: "Fiber", sourceId: "S1", quantity: 2.8, unit: "g" },
        { nutrientId: "Mono+Di", sourceId: "S1", quantity: 4.7, unit: "g" },
        { nutrientId: "Mettet", sourceId: "S1", quantity: 0.03, unit: "g" },
        // NaCl mangler
      ],
    });
    expect(() => buildAcquiredRow(missingNaCl, RETRIEVED_AT)).toThrow(/NaCl/);
  });
});

describe("slugify", () => {
  it("translittererer norske tegn og lager en mønster-gyldig slug", () => {
    expect(slugify("Gulrot")).toBe("gulrot");
    expect(slugify("Rød løk")).toBe("rod-lok");
    expect(slugify("Grønnkål, rå")).toBe("gronnkal-ra");
    expect(slugify("  Smør  ")).toBe("smor");
    expect(slugify("Crème fraîche 35 %")).toBe("cr-me-fra-che-35"); // ukjente tegn → bindestrek
  });
});

describe("inferCategory", () => {
  it("utleder kategori fra hovedmatvaregruppen (to-sifret format)", () => {
    expect(inferCategory(buildApiFood({ foodGroupId: "01.1" }))).toBe("meieri");
    expect(inferCategory(buildApiFood({ foodGroupId: "02.2" }))).toBe("egg");
    expect(inferCategory(buildApiFood({ foodGroupId: "03.5" }))).toBe("kjøtt");
    expect(inferCategory(buildApiFood({ foodGroupId: "04.0" }))).toBe("fisk_skalldyr");
    expect(inferCategory(buildApiFood({ foodGroupId: "05.9" }))).toBe("korn");
    expect(inferCategory(buildApiFood({ foodGroupId: "08.2" }))).toBe("fett_olje");
  });

  it("håndterer Matvaretabellens en-sifrede live-format («5.2», «1.4.4» …)", () => {
    // VIKTIG: live-API-et gir «6.2»/«1.1», ikke «06»/«01» – null-paddingen må slå inn.
    expect(inferCategory(buildApiFood({ foodGroupId: "1.1" }))).toBe("meieri");
    expect(inferCategory(buildApiFood({ foodGroupId: "5.2" }))).toBe("korn");
    expect(inferCategory(buildApiFood({ foodGroupId: "8.2" }))).toBe("fett_olje");
    expect(inferCategory(buildApiFood({ foodGroupId: "1.4.4" }))).toBe("meieri");
  });

  // Gruppene er lest av Matvaretabellens egen gruppeliste, ikke av koden (#674).
  it.each([
    ["søtpotet 06.136", "6.2", "grønnsak"],
    ["kidneybønner 06.090", "12", "belgfrukt"],
    ["vannmelon 06.543", "13.2", "frukt"],
    ["pekannøtter 06.593", "14.2", "nøtter_frø"],
    ["bringebær", "13.1", "frukt"],
    ["kanel 06.156", "16", "krydder_urter"],
    ["soyasaus 10.126", "10.11", "sauser_smakstilsetninger"],
  ])("gir %s (gruppe %s) kategorien %s", (_food, foodGroupId, category) => {
    expect(inferCategory(buildApiFood({ foodGroupId }))).toBe(category);
  });

  // Navn og grupper er lest av Matvaretabellens egen liste 1.1.2027 (#1112).
  it.each([
    ["Kikertmel", "5.1", "belgfrukt"],
    ["Kikertmel, økologisk", "5.1", "belgfrukt"],
    ["Soyamel, med mindre fett", "5.1", "belgfrukt"],
    ["Mandelmel", "5.1", "nøtter_frø"],
    ["Kokosmel", "5.1", "nøtter_frø"],
    ["Potetmel, potetstivelse", "5.1", "annet"],
    ["Rugmel, siktet", "5.1", "korn"],
    ["Havremel", "5.1", "korn"],
    ["Ghee", "8.1", "meieri"],
    ["Smør, usaltet", "8.1", "meieri"],
    ["Ghee, vegetabilsk", "8.1", "fett_olje"],
    ["Margarin, myk", "8.1", "fett_olje"],
    ["Rapsolje", "8.2", "fett_olje"],
  ])("gir %s (gruppe %s) kategorien til råvaren: %s", (foodName, foodGroupId, category) => {
    expect(inferCategory(buildApiFood({ foodName, foodGroupId }))).toBe(category);
  });

  // Et for godt gjett hever helseskåren (grønnsak og frukt gir 88, «annet» 50), så blandede grupper
  // gjettes ikke, men meldes til vurdering.
  it.each([
    ["bringebærsyltetøy", "13.3"],
    ["ketchup", "6.6"],
    ["pommes frites", "15.2"],
    ["potet", "15.1"],
    ["quinoa", "14.1"],
    ["peanøttsmør", "14.3"],
    ["brunt sukker", "7.1"],
    ["vann", "9.6"],
    ["sennep", "10.7"],
  ])("gir «annet» for %s i den blandede gruppen %s", (_food, foodGroupId) => {
    expect(inferCategory(buildApiFood({ foodGroupId }))).toBe("annet");
  });
});

describe("rowSourceIds + mergeSourceCodes (ADR 0073: provenans for kildekoder)", () => {
  // Rad med distinkte kildekoder: energi «B», kalorier «A», konstituenter «C» (+ én «A»).
  const row = buildAcquiredRow(
    buildApiFood({
      energy: { sourceId: "B", quantity: 180, unit: "kJ" },
      calories: { sourceId: "A", quantity: 43, unit: "kcal" },
      constituents: [
        { nutrientId: "Protein", sourceId: "A", quantity: 1.1, unit: "g" },
        { nutrientId: "Fett", sourceId: "C", quantity: 0.2, unit: "g" },
        { nutrientId: "Karbo", sourceId: "C", quantity: 9.6, unit: "g" },
        { nutrientId: "Fiber", sourceId: "C", quantity: 2.8, unit: "g" },
        { nutrientId: "Mono+Di", sourceId: "C", quantity: 4.7, unit: "g" },
        { nutrientId: "Mettet", sourceId: "C", quantity: 0.03, unit: "g" },
        { nutrientId: "NaCl", sourceId: "C", quantity: 0.05, unit: "g" },
      ],
    }),
    RETRIEVED_AT,
  );

  it("rowSourceIds gir de unike kildekodene (energi + kalorier + konstituenter), sortert", () => {
    expect(rowSourceIds(row)).toEqual(["A", "B", "C"]);
  });

  it("mergeSourceCodes legger til manglende koder fra sources.json og beholder eksisterende", () => {
    const merged = mergeSourceCodes(
      { A: "kilde A (uendret)" },
      row,
      new Map([
        ["B", "kilde B"],
        ["C", "kilde C"],
      ]),
    );
    expect(merged).toEqual({ A: "kilde A (uendret)", B: "kilde B", C: "kilde C" });
  });

  it("rører ikke eksisterende koder når raden ikke har nye", () => {
    const existing = { A: "x", B: "y", C: "z" };
    expect(mergeSourceCodes(existing, row, new Map())).toEqual(existing);
  });

  it("KASTER hvis en ny kildekode mangler beskrivelse (ingen hull i provenansen)", () => {
    // «C» mangler i descriptions ⇒ skal kaste.
    expect(() =>
      mergeSourceCodes(
        {},
        row,
        new Map([
          ["A", "a"],
          ["B", "b"],
        ]),
      ),
    ).toThrow(/C/);
  });
});

describe("findSelectionCollision (ADR 0073: ingen dupliserte ingrediens-id-er)", () => {
  const existing: IngredientSelection[] = [
    {
      foodId: "06.036",
      ingredientId: "ing-mvt-gulrot",
      slug: "gulrot",
      canonicalName: "Gulrot",
      category: "grønnsak",
      rationale: "kuratert",
    },
  ];

  it("flagger en ANNEN variant som gir samme ingredient-id/slug (f.eks. importert gulrot)", () => {
    const proposed: IngredientSelection = {
      foodId: "06.747",
      ingredientId: "ing-mvt-gulrot",
      slug: "gulrot",
      canonicalName: "Gulrot",
      category: "grønnsak",
      rationale: "auto",
    };
    expect(findSelectionCollision(proposed, existing)?.foodId).toBe("06.036");
  });

  it("flagger IKKE samme foodId (samme matvare, fanges av foodId-sjekken)", () => {
    const sameFood: IngredientSelection = {
      foodId: "06.036",
      ingredientId: "ing-mvt-gulrot",
      slug: "gulrot",
      canonicalName: "Gulrot",
      category: "grønnsak",
      rationale: "auto",
    };
    expect(findSelectionCollision(sameFood, existing)).toBeUndefined();
  });

  it("flagger IKKE en genuint ny ingrediens", () => {
    const proposed: IngredientSelection = {
      foodId: "06.085",
      ingredientId: "ing-mvt-squash",
      slug: "squash",
      canonicalName: "Squash",
      category: "grønnsak",
      rationale: "auto",
    };
    expect(findSelectionCollision(proposed, existing)).toBeUndefined();
  });
});

describe("proposeSelection", () => {
  it("bruker basisnavnet (delen før komma) og utleder id/slug/kategori", () => {
    const selection = proposeSelection(
      buildApiFood({ foodId: "06.036", foodName: "Gulrot, norsk, rå", foodGroupId: "06.2" }),
    );
    expect(selection.foodId).toBe("06.036");
    expect(selection.canonicalName).toBe("Gulrot");
    expect(selection.slug).toBe("gulrot");
    expect(selection.ingredientId).toBe("ing-mvt-gulrot");
    expect(selection.category).toBe("grønnsak"); // gruppe 6.2
    expect(selection.rationale).toMatch(/utledet av matvaregruppe/);
  });

  it("respekterer en manuelt valgt kategori og noterer det i rationale", () => {
    const selection = proposeSelection(buildApiFood({ foodName: "Gulrot, norsk, rå" }), {
      category: "grønnsak",
    });
    expect(selection.category).toBe("grønnsak");
    expect(selection.rationale).toMatch(/valgt manuelt/);
  });

  it("kaster hvis navnet ikke gir en brukbar slug", () => {
    expect(() => proposeSelection(buildApiFood({ foodName: "—" }))).toThrow();
  });

  it("disambiguate bruker de to første komma-segmentene (ADR 0153, funn #5: cayenne↔pepper)", () => {
    const selection = proposeSelection(
      buildApiFood({ foodId: "06.165", foodName: "Pepper, cayenne, rød", foodGroupId: "06.0" }),
      { disambiguate: true },
    );
    expect(selection.slug).toBe("pepper-cayenne");
    expect(selection.ingredientId).toBe("ing-mvt-pepper-cayenne");
    expect(selection.canonicalName).toBe("Pepper, cayenne");
  });

  it("disambiguate uten variant-segment gir samme slug som basisnavnet (fanges som kollisjon)", () => {
    const plain = proposeSelection(buildApiFood({ foodName: "Bakepulver" }));
    const disambiguated = proposeSelection(buildApiFood({ foodName: "Bakepulver" }), {
      disambiguate: true,
    });
    expect(disambiguated.slug).toBe(plain.slug);
  });
});
