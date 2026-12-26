import { describe, expect, it } from "vitest";
import { Ingredient } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { massFactProvenanceFor } from "./ingredient-mass-provenance";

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
