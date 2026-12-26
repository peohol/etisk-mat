import { describe, expect, it } from "vitest";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { expandBorrowsFor } from "@/data/ingredient-data-borrow";
import {
  buildPublishedIngredients,
  withoutUnusedWeightLenders,
  withReviewableRecipeIngredients,
} from "./published-ingredients";

// Ingrediens-katalogen reflekterer aktive datalån (ADR 0131, slice 4c): lånt tetthet settes på
// låntakere, og utlånere tas ALLTID med (så «lånt fra X»-lenken har en gyldig side – sporbarhet).
const CHILIPULVER = "ing-mvt-chilipulver"; // korpus-ingrediens med egen tetthet (0,6 g/ml via teskje)

describe("buildPublishedIngredients – datalån i katalogen (slice 4c)", () => {
  it("setter lånt tetthet på en låntaker uten egen tetthet", () => {
    const lenderDensity = matvaretabellenImport.ingredients.find(
      (i) => i.id === CHILIPULVER,
    )?.densityGramPerMl;
    expect(lenderDensity).toBeGreaterThan(0);

    // limesaft (låntaker i korpuset/oppskrifter) låner tetthet fra chilipulver.
    const expansion = expandBorrowsFor([
      { ingredientId: "ing-limesaft", densityFromId: CHILIPULVER, rationale: "test" },
    ]);
    const catalog = buildPublishedIngredients(expansion);
    const limesaft = catalog.find((i) => i.id === "ing-limesaft");
    expect(limesaft?.densityGramPerMl).toBe(lenderDensity);
  });

  it("inkluderer hver utlåner som finnes i korpuset (så «lånt fra X»-lenken har en side)", () => {
    const expansion = expandBorrowsFor([
      { ingredientId: "ing-limesaft", nutritionFromId: CHILIPULVER, rationale: "test" },
    ]);
    const catalog = buildPublishedIngredients(expansion);
    const corpusIds = new Set(matvaretabellenImport.ingredients.map((i) => i.id));
    for (const lenderId of expansion.lenderIds) {
      if (corpusIds.has(lenderId)) {
        expect(catalog.some((i) => i.id === lenderId)).toBe(true);
      }
    }
  });

  it("uten lån er katalogen uendret (rask seed-sti er trygg)", () => {
    const empty = buildPublishedIngredients(expandBorrowsFor([]));
    // Ingen lånte tettheter ⇒ ingen låntaker får en tetthet den ikke hadde fra før.
    const limesaft = empty.find((i) => i.id === "ing-limesaft");
    // limesaft har ingen egen tetthet og ingen lån her ⇒ undefined.
    expect(limesaft?.densityGramPerMl).toBeUndefined();
  });
});

describe("vektutlånere som ingen oppskrift bruker, måles ikke for hull (#718)", () => {
  const LENDER = "ing-test-utlaner";
  const borrows = (fields: { nutritionFromId?: string; densityFromId?: string }) =>
    expandBorrowsFor([{ ingredientId: "ing-test-lantaker", rationale: "test", ...fields }]);
  const catalogue = [
    { ...matvaretabellenImport.ingredients[0]!, id: LENDER, slug: "test-utlaner" },
  ];
  const measured = (expansion: ReturnType<typeof expandBorrowsFor>, usedIds: string[] = []) =>
    withoutUnusedWeightLenders(catalogue, expansion, usedIds).map((ingredient) => ingredient.id);

  it("utelates når den bare låner bort vekt", () => {
    expect(measured(borrows({ densityFromId: LENDER }))).toEqual([]);
  });

  it("måles når en publisert oppskrift bruker den", () => {
    expect(measured(borrows({ densityFromId: LENDER }), [LENDER])).toEqual([LENDER]);
  });

  it("måles når den låner bort næring", () => {
    const expansion = borrows({ nutritionFromId: LENDER, densityFromId: LENDER });
    expect(measured(expansion)).toEqual([LENDER]);
  });

  it("sennep måles først når en oppskrift på vei gjennom pipelinen bruker den", () => {
    const sennep = "ing-mvt-sennep";
    const expansion = borrows({ densityFromId: sennep });
    const full = buildPublishedIngredients(expansion);
    expect(full.some((ingredient) => ingredient.id === sennep)).toBe(true);
    const base = withoutUnusedWeightLenders(full, expansion, []);
    const idsFor = (ingredientIds: string[]) =>
      withReviewableRecipeIngredients(base, expansion, new Set(), new Set(), {
        ingredientIds,
        ingredientDrafts: [],
      }).map((ingredient) => ingredient.id);
    expect(idsFor([])).not.toContain(sennep);
    expect(idsFor([sennep])).toContain(sennep);
  });
});
