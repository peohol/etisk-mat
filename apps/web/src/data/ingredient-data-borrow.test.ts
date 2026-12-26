import { describe, expect, it } from "vitest";
import type { Ingredient, IngredientDataBorrow } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { expandBorrowsFor, unionBorrows } from "./ingredient-data-borrow";
import { publishedIngredientNutrition } from "./published-ingredient-detail";

// En lett låntaker-ingrediens uten egen næring/tetthet (som et pipeline-utkast). Næringen skal komme
// fra utlåneren via lånet, ikke fra ingrediensen selv.
const borrowerIngredient: Ingredient = {
  id: "ing-test-borrower",
  slug: "test-borrower",
  canonicalName: "Testlåntaker",
  category: "other",
  isExampleData: false,
} as unknown as Ingredient;

// En ekte Matvaretabellen-utlåner med næringsdata.
const GULROT = "ing-mvt-gulrot";

describe("unionBorrows (DB vinner, seed som fallback – ADR 0131)", () => {
  const seed: IngredientDataBorrow[] = [
    { ingredientId: "ing-limesaft", nutritionFromId: "ing-mvt-sitronsaft", rationale: "seed" },
    { ingredientId: "ing-kun-seed", nutritionFromId: GULROT, rationale: "kun seed" },
  ];

  it("lar et DB-lån overstyre seed-lånet for samme låntaker", () => {
    const fromDb: IngredientDataBorrow[] = [
      { ingredientId: "ing-limesaft", nutritionFromId: GULROT, rationale: "db vinner" },
    ];
    const result = unionBorrows(seed, fromDb);
    const limesaft = result.find((b) => b.ingredientId === "ing-limesaft");
    expect(limesaft?.nutritionFromId).toBe(GULROT);
    expect(limesaft?.rationale).toBe("db vinner");
  });

  it("beholder seed-lån for låntakere DB ikke har (fallback)", () => {
    const result = unionBorrows(seed, []);
    expect(result.find((b) => b.ingredientId === "ing-kun-seed")).toBeDefined();
  });

  it("tar med nye DB-lån i tillegg til seed", () => {
    const fromDb: IngredientDataBorrow[] = [
      { ingredientId: "ing-ny-db", densityFromId: GULROT, rationale: "ny" },
    ];
    const result = unionBorrows(seed, fromDb);
    expect(result.find((b) => b.ingredientId === "ing-ny-db")).toBeDefined();
    expect(result).toHaveLength(3);
  });
});

describe("expandBorrowsFor + publishedIngredientNutrition (DB-lån slår ut i visningen)", () => {
  it("gir låntakeren lånt næring fra utlåneren", () => {
    const expansion = expandBorrowsFor([
      { ingredientId: borrowerIngredient.id, nutritionFromId: GULROT, rationale: "test" },
    ]);
    // Utlåneren (gulrot) har helse-bevis, så låntakeren får lånte næringsbevis.
    expect(
      expansion.borrowedHealthEvidenceByIngredientId.get(borrowerIngredient.id)?.length ?? 0,
    ).toBeGreaterThan(0);

    const nutrition = publishedIngredientNutrition(borrowerIngredient, expansion);
    expect(nutrition.evidence.length).toBeGreaterThan(0);
    // «Lånt fra X»-info peker på gulrot.
    expect(nutrition.borrow?.nutritionFrom?.id).toBe(GULROT);
    expect(nutrition.borrow?.nutritionFrom?.name).toBe(
      matvaretabellenImport.ingredients.find((i) => i.id === GULROT)?.canonicalName,
    );
  });

  it("setter lånt tetthet på en låntaker uten egen tetthet", () => {
    const lender = matvaretabellenImport.ingredients.find(
      (i) => i.densityGramPerMl !== undefined && i.densityGramPerMl > 0,
    );
    expect(lender).toBeDefined();
    const expansion = expandBorrowsFor([
      { ingredientId: borrowerIngredient.id, densityFromId: lender!.id, rationale: "tetthet" },
    ]);
    const withDensity = expansion.applyBorrowedDensity(borrowerIngredient);
    expect(withDensity.densityGramPerMl).toBe(lender!.densityGramPerMl);
  });

  it("uten lån for ingrediensen er det ingen «lånt fra»-info", () => {
    const expansion = expandBorrowsFor([]);
    expect(expansion.borrowInfoFor(borrowerIngredient.id)).toBeNull();
    const nutrition = publishedIngredientNutrition(borrowerIngredient, expansion);
    expect(nutrition.borrow).toBeNull();
  });
});

describe("BorrowExpansion.signature (rute-trygg memoiseringsnøkkel)", () => {
  const a: IngredientDataBorrow = {
    ingredientId: "ing-limesaft",
    nutritionFromId: GULROT,
    rationale: "a",
  };
  const b: IngredientDataBorrow = {
    ingredientId: "ing-ny",
    densityFromId: GULROT,
    rationale: "b",
  };

  it("er uavhengig av rekkefølge og av rationale", () => {
    expect(expandBorrowsFor([a, b]).signature).toBe(expandBorrowsFor([b, a]).signature);
    expect(expandBorrowsFor([{ ...a, rationale: "ulik tekst" }]).signature).toBe(
      expandBorrowsFor([a]).signature,
    );
  });

  it("skiller seg når utlåneren endres (så cachen ikke gjenbrukes feil)", () => {
    expect(expandBorrowsFor([a]).signature).not.toBe(
      expandBorrowsFor([{ ...a, nutritionFromId: "ing-mvt-sitronsaft" }]).signature,
    );
    // Samme matvare gir en annen sikkerhet enn en stedfortreder, som er standard (#683).
    expect(expandBorrowsFor([{ ...a, nutritionMatch: "same_food" }]).signature).not.toBe(
      expandBorrowsFor([a]).signature,
    );
    expect(expandBorrowsFor([{ ...a, nutritionMatch: "proxy" }]).signature).toBe(
      expandBorrowsFor([a]).signature,
    );
  });
});

describe("versjonerte Matvaretabellen-rader fra databasen (ADR 0185)", () => {
  const evidence = matvaretabellenImport.evidence
    .filter((item) => item.subjectId === GULROT && item.dimension === "health")
    .map((item) => ({ ...item, id: `${item.id}-db`, subjectId: borrowerIngredient.id }));
  const snapshot = {
    id: "3f2a9c1e-0000-4000-8000-000000000000",
    ingredientId: borrowerIngredient.id,
    evidence,
    densityGramPerMl: 0.5,
    massSources: [],
  };

  it("gir ingrediensen næring og tetthet når den ikke har lån", () => {
    const expansion = expandBorrowsFor([], [snapshot]);
    expect(
      publishedIngredientNutrition(borrowerIngredient, expansion).evidence.length,
    ).toBeGreaterThan(10);
    expect(expansion.applyBorrowedDensity(borrowerIngredient).densityGramPerMl).toBe(0.5);
    expect(expansion.signature).toContain(`snap:${snapshot.id}`);
    expect(expansion.borrowInfoFor(borrowerIngredient.id)).toBeNull();
  });

  it("sier hvilken matvare som er brukt når raden er en stedfortreder (#683)", () => {
    const standIn = { ...snapshot, standInFoodName: "Sirup" };
    expect(expandBorrowsFor([], [standIn]).borrowInfoFor(borrowerIngredient.id)).toEqual({
      standInFoodName: "Sirup",
    });
    // Et lån går foran raden, så stedfortrederen brukes ikke og nevnes ikke.
    const borrow: IngredientDataBorrow = {
      ingredientId: borrowerIngredient.id,
      nutritionFromId: "ing-mvt-sitronsaft",
      nutritionMatch: "same_food",
      rationale: "redaktør",
    };
    const info = expandBorrowsFor([borrow], [standIn]).borrowInfoFor(borrowerIngredient.id);
    expect(info).toMatchObject({ nutritionMatch: "same_food" });
    expect(info?.standInFoodName).toBeUndefined();
  });

  it("et redaktørlån for samme ingrediens går foran raden", () => {
    const borrow: IngredientDataBorrow = {
      ingredientId: borrowerIngredient.id,
      nutritionFromId: "ing-mvt-sitronsaft",
      rationale: "redaktør",
    };
    const expansion = expandBorrowsFor([borrow], [snapshot]);
    const ids = (
      expansion.borrowedHealthEvidenceByIngredientId.get(borrowerIngredient.id) ?? []
    ).map((item) => item.id);
    expect(ids.some((id) => id.endsWith("-db"))).toBe(false);
  });
});
