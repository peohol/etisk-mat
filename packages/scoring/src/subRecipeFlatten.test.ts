import { describe, expect, it } from "vitest";
import { lineEdibleFraction, type Ingredient, type Recipe } from "@etisk-mat/domain";
import { buildEffectiveRecipe, MAX_SUBRECIPE_DEPTH } from "./subRecipeFlatten";
import { resolveRecipeMassLines } from "./mass";

function ing(id: string, overrides: Partial<Ingredient> = {}): Ingredient {
  return {
    id,
    canonicalName: id,
    slug: id,
    category: "grønnsak",
    evidenceIds: [],
    status: "draft",
    isExampleData: false,
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
    ...overrides,
  };
}

/** En gram-linje (kanonisk g). */
function gramLine(ingredientId: string, grams: number, extra: Record<string, unknown> = {}) {
  return {
    ingredientId,
    displayQuantity: grams,
    displayUnit: "g" as const,
    canonicalQuantity: grams,
    canonicalUnit: "g" as const,
    ...extra,
  };
}

function recipe(id: string, ingredients: unknown[], overrides: Partial<Recipe> = {}): Recipe {
  return {
    id,
    title: id,
    slug: id,
    servings: 2,
    ingredients,
    equipment: [],
    preparationSteps: [],
    cookingSteps: [],
    steps: ["Bland."],
    source: {
      id: "src-1",
      sourceType: "manual_entry",
      title: "Testkilde",
      retrievedAt: "2026-06-01T00:00:00.000Z",
    },
    scores: [],
    tags: [],
    status: "draft",
    isExampleData: false,
    createdAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
    ...overrides,
  } as Recipe;
}

const ingredientsById = new Map<string, Ingredient>([
  ["ing-tomat", ing("ing-tomat")],
  ["ing-løk", ing("ing-løk")],
  ["ing-chili", ing("ing-chili")],
  ["ing-pico", ing("ing-pico")],
  ["ing-avokado", ing("ing-avokado")],
]);

describe("buildEffectiveRecipe – ingen underoppskrift", () => {
  it("returnerer SAMME oppskriftsobjekt uendret (referanse-likhet) når ingen linje har subRecipeId", () => {
    const r = recipe("recipe-vanlig", [gramLine("ing-tomat", 100)]);
    const result = buildEffectiveRecipe(r, { recipesById: new Map(), ingredientsById });
    expect(result.effectiveRecipe).toBe(r);
    expect(result.expansions).toEqual([]);
    expect(result.caveats).toEqual([]);
  });
});

describe("buildEffectiveRecipe – grunnleggende utflating", () => {
  const pico = recipe("recipe-pico", [gramLine("ing-tomat", 100), gramLine("ing-løk", 100)]);

  it("erstatter underoppskrift-linjen med underoppskriftens egne masse-skalerte linjer (skala 1)", () => {
    const parent = recipe("recipe-guac", [
      gramLine("ing-avokado", 300),
      gramLine("ing-pico", 200, { subRecipeId: "recipe-pico" }),
    ]);
    const { effectiveRecipe, expansions, caveats } = buildEffectiveRecipe(parent, {
      recipesById: new Map([["recipe-pico", pico]]),
      ingredientsById,
    });
    expect(caveats).toEqual([]);
    // Avokado beholdes; pico-linjen erstattes av tomat + løk (100 g hver, skala 200/200 = 1).
    const byId = new Map(effectiveRecipe.ingredients.map((l) => [l.ingredientId, l]));
    expect(byId.get("ing-avokado")?.canonicalQuantity).toBe(300);
    expect(byId.get("ing-tomat")?.canonicalQuantity).toBeCloseTo(100, 6);
    expect(byId.get("ing-løk")?.canonicalQuantity).toBeCloseTo(100, 6);
    expect(byId.has("ing-pico")).toBe(false);
    expect(expansions).toHaveLength(1);
    expect(expansions[0]).toMatchObject({
      parentLineIngredientId: "ing-pico",
      subRecipeId: "recipe-pico",
      parentLineGrams: 200,
      subTotalGrams: 200,
      scaleFactor: 1,
      injectedLineCount: 2,
      unresolvedLineCount: 0,
    });
  });

  it("masse-skalerer underoppskriftens linjer når foreldreretten bruker mindre enn én batch", () => {
    const parent = recipe("recipe-guac", [
      gramLine("ing-pico", 100, { subRecipeId: "recipe-pico" }),
    ]);
    const { effectiveRecipe, expansions } = buildEffectiveRecipe(parent, {
      recipesById: new Map([["recipe-pico", pico]]),
      ingredientsById,
    });
    // 100 g av en 200 g-batch → skala 0,5 → 50 g tomat + 50 g løk.
    const byId = new Map(
      effectiveRecipe.ingredients.map((l) => [l.ingredientId, l.canonicalQuantity]),
    );
    expect(byId.get("ing-tomat")).toBeCloseTo(50, 6);
    expect(byId.get("ing-løk")).toBeCloseTo(50, 6);
    expect(expansions[0]?.scaleFactor).toBeCloseTo(0.5, 6);
  });

  it("rapporterer lineOrigins som mapper hver flat linje til foreldrelinjens indeks", () => {
    const parent = recipe("recipe-guac", [
      gramLine("ing-avokado", 300),
      gramLine("ing-pico", 200, { subRecipeId: "recipe-pico" }),
    ]);
    const { effectiveRecipe, lineOrigins } = buildEffectiveRecipe(parent, {
      recipesById: new Map([["recipe-pico", pico]]),
      ingredientsById,
    });
    // Effektiv: [avokado(0), tomat(1), løk(1)] – avokado fra linje 0, begge pico-råvarene fra linje 1.
    expect(lineOrigins).toHaveLength(effectiveRecipe.ingredients.length);
    expect(lineOrigins).toEqual([0, 1, 1]);
  });

  it("gir identitets-lineOrigins for en oppskrift uten underoppskrift", () => {
    const r = recipe("recipe-vanlig", [gramLine("ing-tomat", 100), gramLine("ing-løk", 50)]);
    const { lineOrigins } = buildEffectiveRecipe(r, { recipesById: new Map(), ingredientsById });
    expect(lineOrigins).toEqual([0, 1]);
  });
});

describe("buildEffectiveRecipe – varer veid med skall", () => {
  it("prisen på en bakepotet gjelder fortsatt hele vekten i en underoppskrift", () => {
    const words = ["bakepotet"];
    const potato = ing("ing-potet", {
      edibleFraction: 0.82,
      gramPerPiece: 55,
      variantWeights: [{ name: "bakepotet", words, gramPerPiece: 213, eatenWithPeel: true }],
    });
    const ingredients = new Map([...ingredientsById, [potato.id, potato]]);
    const fractionOf = (note: string, grams: number) => {
      const pieces = { displayQuantity: 1, displayUnit: "stk", note };
      const sub = recipe("recipe-fyll", [gramLine(potato.id, grams, pieces)]);
      const main = recipe("recipe-hoved", [
        gramLine("ing-pico", 100, { subRecipeId: "recipe-fyll" }),
      ]);
      const { effectiveRecipe } = buildEffectiveRecipe(main, {
        recipesById: new Map([[sub.id, sub]]),
        ingredientsById: ingredients,
      });
      const [flat] = effectiveRecipe.ingredients;
      expect(flat?.ingredientId).toBe(potato.id);
      return lineEdibleFraction(flat!, potato, new Map());
    };
    expect(fractionOf("bakepotet", 213)).toBe(1);
    expect(fractionOf("", 55)).toBe(0.82);
  });
});

describe("buildEffectiveRecipe – bevart dekningshull (Codex P2 fra ADR 0120)", () => {
  it("injiserer en uløst sentinel-linje per uløst underoppskrift-linje, så massCoverage speiler gapet", () => {
    // Underoppskrift: 100 g tomat (løses) + 3 stk chili uten standardvekt (løses IKKE).
    const sub = recipe("recipe-salsa", [
      gramLine("ing-tomat", 100),
      { ingredientId: "ing-chili", displayQuantity: 3, displayUnit: "stk", note: "uten frø" },
    ]);
    const parent = recipe("recipe-rett", [
      {
        ingredientId: "ing-pico",
        displayQuantity: 100,
        displayUnit: "stk",
        subRecipeId: "recipe-salsa",
      },
    ]);
    const { effectiveRecipe, expansions } = buildEffectiveRecipe(parent, {
      recipesById: new Map([["recipe-salsa", sub]]),
      // pico-plassholderen får en standardvekt så foreldrelinjen (100 stk) får masse.
      ingredientsById: new Map([
        ...ingredientsById,
        ["ing-pico", ing("ing-pico", { gramPerPiece: 1 })],
      ]),
    });
    expect(expansions[0]).toMatchObject({ injectedLineCount: 1, unresolvedLineCount: 1 });
    // Den effektive oppskriften har en uløst chili-linje som teller i dekningsnevneren.
    const mass = resolveRecipeMassLines(effectiveRecipe, ingredientsById);
    expect(mass.totalLines).toBe(2);
    expect(mass.resolvedLines).toBe(1);
    // En TELT vare uten standardvekt må beholde `missing_canonical_mass` (ikke maskeres som en
    // neglisjerbar «etter smak»-linje), så kcal-skalering fortsatt blokkeres (Codex P2, PR #359).
    const chili = mass.unresolvedMassLines.find((u) => u.ingredientId === "ing-chili");
    expect(chili?.reason).toBe("missing_canonical_mass");
  });

  it("bevarer «etter smak»-årsaken (unspecified_quantity) for en mengdeløs underoppskrift-linje", () => {
    // Underoppskrift: 100 g tomat (løses) + salt «etter smak» (bevisst mengdeløst).
    const sub = recipe("recipe-salsa", [
      gramLine("ing-tomat", 100),
      { ingredientId: "ing-salt", unspecifiedQuantity: true },
    ]);
    const parent = recipe("recipe-rett", [
      {
        ingredientId: "ing-pico",
        displayQuantity: 100,
        displayUnit: "stk",
        subRecipeId: "recipe-salsa",
      },
    ]);
    const withSalt = new Map([
      ...ingredientsById,
      ["ing-pico", ing("ing-pico", { gramPerPiece: 1 })],
      ["ing-salt", ing("ing-salt")],
    ]);
    const { effectiveRecipe } = buildEffectiveRecipe(parent, {
      recipesById: new Map([["recipe-salsa", sub]]),
      ingredientsById: withSalt,
    });
    const mass = resolveRecipeMassLines(effectiveRecipe, withSalt);
    const salt = mass.unresolvedMassLines.find((u) => u.ingredientId === "ing-salt");
    expect(salt?.reason).toBe("unspecified_quantity");
  });

  it("bevarer en SKALERT øvre masse-grense for en begrensbar (ml uten tetthet) underoppskrift-linje (Codex P2)", () => {
    // Underoppskrift: 100 g tomat (løses) + 5 ml chili uten tetthet (uløst, men BEGRENSBAR via volum).
    const sub = recipe("recipe-salsa", [
      gramLine("ing-tomat", 100),
      {
        ingredientId: "ing-chili",
        displayQuantity: 1,
        displayUnit: "ts",
        canonicalQuantity: 5,
        canonicalUnit: "ml",
      },
    ]);
    // Foreldrelinjen får masse 200 g (200 stk × 1 g) ⇒ scaleFactor = 200/100 = 2.
    const parent = recipe("recipe-rett", [
      {
        ingredientId: "ing-pico",
        displayQuantity: 200,
        displayUnit: "stk",
        subRecipeId: "recipe-salsa",
      },
    ]);
    const { effectiveRecipe, expansions } = buildEffectiveRecipe(parent, {
      recipesById: new Map([["recipe-salsa", sub]]),
      ingredientsById: new Map([
        ...ingredientsById,
        ["ing-pico", ing("ing-pico", { gramPerPiece: 1 })],
      ]),
    });
    expect(expansions[0]).toMatchObject({
      injectedLineCount: 1,
      unresolvedLineCount: 1,
      scaleFactor: 2,
    });
    const mass = resolveRecipeMassLines(effectiveRecipe, ingredientsById);
    const chili = mass.unresolvedMassLines.find((u) => u.ingredientId === "ing-chili");
    expect(chili).toBeDefined();
    // 5 ml × scaleFactor 2 = 10 ml; øvre grense = 10 × MAX_PLAUSIBLE_FOOD_DENSITY_G_PER_ML (2) = 20 g.
    expect(chili?.upperBoundGrams).toBeCloseTo(20, 6);
  });
});

describe("buildEffectiveRecipe – degradering (manglende data holder aldri retten tilbake)", () => {
  it("beholder linjen uflatet med caveat når underoppskriften ikke finnes i oppslaget", () => {
    const parent = recipe("recipe-rett", [
      gramLine("ing-pico", 200, { subRecipeId: "recipe-mangler" }),
    ]);
    const { effectiveRecipe, expansions, caveats } = buildEffectiveRecipe(parent, {
      recipesById: new Map(),
      ingredientsById,
    });
    expect(expansions).toEqual([]);
    expect(caveats[0]).toContain("finnes ikke i oppslaget");
    expect(effectiveRecipe.ingredients).toHaveLength(1);
    expect(effectiveRecipe.ingredients[0]?.ingredientId).toBe("ing-pico");
  });

  it("beholder linjen uflatet med caveat når foreldrelinjen mangler løsbar masse", () => {
    const sub = recipe("recipe-pico", [gramLine("ing-tomat", 100)]);
    const parent = recipe("recipe-rett", [
      { ingredientId: "ing-pico", unspecifiedQuantity: true, subRecipeId: "recipe-pico" },
    ]);
    const { effectiveRecipe, caveats } = buildEffectiveRecipe(parent, {
      recipesById: new Map([["recipe-pico", sub]]),
      ingredientsById,
    });
    expect(caveats[0]).toContain("foreldrelinjen mangler løsbar masse");
    expect(effectiveRecipe.ingredients).toHaveLength(1);
    expect(effectiveRecipe.ingredients[0]?.subRecipeId).toBe("recipe-pico");
  });

  it("beholder linjen uflatet med caveat når underoppskriften fikk null løsbar masse", () => {
    const sub = recipe("recipe-pico", [
      { ingredientId: "ing-chili", displayQuantity: 3, displayUnit: "stk", note: "uten masse" },
    ]);
    const parent = recipe("recipe-rett", [
      gramLine("ing-pico", 200, { subRecipeId: "recipe-pico" }),
    ]);
    const { caveats } = buildEffectiveRecipe(parent, {
      recipesById: new Map([["recipe-pico", sub]]),
      ingredientsById,
    });
    expect(caveats[0]).toContain("underoppskriften fikk ingen løsbar masse");
  });
});

describe("buildEffectiveRecipe – rekursjon og sykler", () => {
  it("flater ut nøstede underoppskrifter (A → B → C)", () => {
    const c = recipe("recipe-c", [gramLine("ing-tomat", 100)]);
    const b = recipe("recipe-b", [gramLine("ing-pico", 100, { subRecipeId: "recipe-c" })]);
    const a = recipe("recipe-a", [gramLine("ing-avokado", 100, { subRecipeId: "recipe-b" })]);
    const { effectiveRecipe, expansions, caveats } = buildEffectiveRecipe(a, {
      recipesById: new Map([
        ["recipe-b", b],
        ["recipe-c", c],
      ]),
      ingredientsById,
    });
    expect(caveats).toEqual([]);
    // Til slutt: bare tomat (fra C), skala 1 hele veien.
    expect(effectiveRecipe.ingredients.map((l) => l.ingredientId)).toEqual(["ing-tomat"]);
    expect(effectiveRecipe.ingredients[0]?.canonicalQuantity).toBeCloseTo(100, 6);
    // Begge nivåene gir et ekspansjons-spor.
    expect(expansions).toHaveLength(2);
  });

  it("stopper på sirkulær referanse (A → B → A) uten uendelig løkke", () => {
    const a = recipe("recipe-a", [gramLine("ing-avokado", 100, { subRecipeId: "recipe-b" })]);
    const b = recipe("recipe-b", [gramLine("ing-tomat", 100, { subRecipeId: "recipe-a" })]);
    const { caveats } = buildEffectiveRecipe(a, {
      recipesById: new Map([
        ["recipe-a", a],
        ["recipe-b", b],
      ]),
      ingredientsById,
    });
    expect(caveats.some((c) => c.includes("sirkulær referanse"))).toBe(true);
  });

  it("stopper på direkte selvreferanse", () => {
    const a = recipe("recipe-a", [gramLine("ing-tomat", 100, { subRecipeId: "recipe-a" })]);
    const { caveats } = buildEffectiveRecipe(a, {
      recipesById: new Map([["recipe-a", a]]),
      ingredientsById,
    });
    expect(caveats.some((c) => c.includes("sirkulær referanse"))).toBe(true);
  });

  it("respekterer maks rekursjonsdybde", () => {
    // Bygg en lineær kjede dypere enn MAX_SUBRECIPE_DEPTH.
    const recipesById = new Map<string, Recipe>();
    const chainLength = MAX_SUBRECIPE_DEPTH + 2;
    for (let i = 0; i < chainLength; i++) {
      const next = i < chainLength - 1 ? `recipe-${i + 1}` : undefined;
      const line = next
        ? gramLine("ing-tomat", 100, { subRecipeId: next })
        : gramLine("ing-tomat", 100);
      recipesById.set(`recipe-${i}`, recipe(`recipe-${i}`, [line]));
    }
    const { caveats } = buildEffectiveRecipe(recipesById.get("recipe-0")!, {
      recipesById,
      ingredientsById,
    });
    expect(caveats.some((c) => c.includes("maks rekursjonsdybde"))).toBe(true);
  });
});

describe("buildEffectiveRecipe – isExampleData-forplantning", () => {
  it("setter effektiv oppskrift til eksempeldata når en utflatet underoppskrift er eksempeldata", () => {
    const sub = recipe("recipe-pico", [gramLine("ing-tomat", 100)], { isExampleData: true });
    const parent = recipe(
      "recipe-rett",
      [gramLine("ing-pico", 100, { subRecipeId: "recipe-pico" })],
      {
        isExampleData: false,
      },
    );
    const { effectiveRecipe } = buildEffectiveRecipe(parent, {
      recipesById: new Map([["recipe-pico", sub]]),
      ingredientsById,
    });
    expect(effectiveRecipe.isExampleData).toBe(true);
  });

  it("beholder false når verken foreldrerett eller underoppskrift er eksempeldata", () => {
    const sub = recipe("recipe-pico", [gramLine("ing-tomat", 100)]);
    const parent = recipe("recipe-rett", [
      gramLine("ing-pico", 100, { subRecipeId: "recipe-pico" }),
    ]);
    const { effectiveRecipe } = buildEffectiveRecipe(parent, {
      recipesById: new Map([["recipe-pico", sub]]),
      ingredientsById,
    });
    expect(effectiveRecipe.isExampleData).toBe(false);
  });
});
