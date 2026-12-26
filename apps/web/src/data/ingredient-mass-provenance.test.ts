import { describe, expect, it } from "vitest";
import { Ingredient } from "@etisk-mat/domain";
import {
  matvaretabellenImport,
  matvaretabellenTestSnapshot,
  nutritionSnapshotData,
} from "@etisk-mat/matvaretabellen";
import { massFactNotes, massFactProvenanceFor } from "./ingredient-mass-provenance";

const TS = "2026-06-15T00:00:00.000Z";

function ingredient(overrides: Record<string, unknown>): Ingredient {
  return Ingredient.parse({
    id: "ing-x",
    canonicalName: "Ukjent",
    slug: "ukjent",
    category: "annet",
    evidenceIds: [],
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  });
}

describe("massFactProvenanceFor", () => {
  it("katalog: rapsolje (Matvaretabellen) har kildebelagt, publiserbar tetthet", () => {
    const rapsolje = matvaretabellenImport.ingredients.find((i) => i.id === "ing-mvt-rapsolje");
    expect(rapsolje).toBeDefined();
    const density = massFactProvenanceFor(rapsolje as Ingredient).find(
      (p) => p.attribute === "densityGramPerMl",
    );
    expect(density?.publishable).toBe(true);
    expect(density?.sourceTitle).toBe("Matvaretabellen");
  });

  it("pipeline-utkast (uten katalog-provenance) re-utleder kilden fra navnet", () => {
    // Et utkast med pipeline-id (ikke i korpuset) + tetthet fra resolveren: kilden re-utledes.
    const draft = ingredient({
      id: "ing-rapsolje-utkast",
      canonicalName: "Rapsolje",
      category: "fett_olje",
      densityGramPerMl: 0.9,
    });
    const density = massFactProvenanceFor(draft).find((p) => p.attribute === "densityGramPerMl");
    expect(density?.publishable).toBe(true);
    expect(density?.sourceTitle).toBe("Matvaretabellen");
  });

  it("re-utleder IKKE når den viste verdien ikke stemmer med kilden (ingen feilattribuering)", () => {
    const tampered = ingredient({
      id: "ing-rapsolje-tuklet",
      canonicalName: "Rapsolje",
      category: "fett_olje",
      densityGramPerMl: 0.5, // ≠ Matvaretabellens 0,90
    });
    expect(massFactProvenanceFor(tampered)).toEqual([]);
  });

  it("avgjør kilden for hvert tall for seg: stykkvekt fra Matvaretabellen, tetthet fra FAO", () => {
    const jalapeno = matvaretabellenImport.ingredients.find(
      (i) => i.gramPerPiece !== undefined && i.canonicalName.toLowerCase() === "jalapeño",
    );
    expect(jalapeno?.densityGramPerMl).toBe(0.5); // FAO «Chili, red»
    const sources = massFactProvenanceFor(jalapeno as Ingredient);
    expect(sources.find((p) => p.attribute === "gramPerPiece")?.sourceTitle).toBe(
      "Matvaretabellen",
    );
    expect(sources.find((p) => p.attribute === "densityGramPerMl")?.sourceTitle).toContain("FAO");
  });

  it("ingen kilde for en ukjent vare", () => {
    const unknown = ingredient({ canonicalName: "Fantasivare", densityGramPerMl: 1.0 });
    expect(massFactProvenanceFor(unknown)).toEqual([]);
  });
});

// Matvaretabellen: gul løk 06.042 har 1 dl = 55 g og 1 stk = 160 g; hvitløk 06.038 har 1 stk = 45 g.
describe("massFactNotes: merkingen følger hvert tall (#723)", () => {
  const onion = (usedFor: "volume_weight" | "piece_weight") =>
    nutritionSnapshotData({
      id: "00000000-0000-4000-8000-000000000723",
      ingredientId: "ing-x",
      ingredientName: "Ukjent",
      foodId: "06.042",
      row: matvaretabellenTestSnapshot.rows.find((row) => row.raw.foodId === "06.042")!,
      lookupKey: "mvt:06.042",
      rationale: "Test.",
      nutritionMatch: "proxy",
      usedFor,
    }).massSources;
  const statuses = (...args: Parameters<typeof massFactNotes>) =>
    massFactNotes(...args).map(({ attribute, status, provenance }) => [
      attribute,
      status,
      provenance?.standInFoodName,
    ]);

  it("lånt vekt per volum og egen stykkvekt: bare volumet er merket", () => {
    const garlic = matvaretabellenImport.ingredients.find((i) => i.id === "ing-mvt-hvitlok")!;
    expect(garlic.gramPerPiece).toBe(45);
    expect(statuses({ ...garlic, densityGramPerMl: 0.55 }, onion("volume_weight"))).toEqual([
      ["densityGramPerMl", "stand_in", "Løk, gul, norsk, rå"],
      ["gramPerPiece", "sourced", undefined],
    ]);
  });

  it("egen vekt per volum og lånt stykkvekt: bare stykket er merket", () => {
    const oil = matvaretabellenImport.ingredients.find((i) => i.id === "ing-mvt-rapsolje")!;
    expect(statuses({ ...oil, gramPerPiece: 160 }, onion("piece_weight"))).toEqual([
      ["densityGramPerMl", "sourced", undefined],
      ["gramPerPiece", "stand_in", "Løk, gul, norsk, rå"],
    ]);
  });

  it("et tall uten kilde sies å mangle den, også når det andre har kilde", () => {
    const oil = matvaretabellenImport.ingredients.find((i) => i.id === "ing-mvt-rapsolje")!;
    expect(statuses({ ...oil, gramPerPiece: 12 })).toEqual([
      ["densityGramPerMl", "sourced", undefined],
      ["gramPerPiece", "missing", undefined],
    ]);
  });
});
