import { describe, expect, it } from "vitest";
import { recipeViewBySlug } from "./recipe-data";
import { recipeLineComplementaryAside, recipeLineMassHintGrams } from "./recipe-line-mass";

/**
 * «~X g»-hintet for telte (stk) linjer. Bruker linjens egen masse når den finnes; hel-vare-vekten
 * (gramPerPiece) gjelder KUN hele stykker – aldri en telt delenhet uten eksplisitt masse (ADR 0099).
 */
describe("recipeLineMassHintGrams", () => {
  it("telt delenhet med eksplisitt masse → linjens canonicalGrams (skalert), ikke hel-vare-vekt", () => {
    const line = { displayUnit: "stk" as const, displayQuantity: 2, countedUnit: "fedd", canonicalGrams: 6, gramPerPiece: 45 };
    expect(recipeLineMassHintGrams(line, 1)).toBe(6);
    expect(recipeLineMassHintGrams(line, 2)).toBe(12); // porsjonsskalering
  });

  it("telt delenhet UTEN eksplisitt masse → ingen hint (ikke hel-vare-vekt, ADR 0099)", () => {
    // Reviewbar/ny fedd-linje før masse er fylt inn: gramPerPiece (hele løken) må ikke vises.
    const line = { displayUnit: "stk" as const, displayQuantity: 2, countedUnit: "fedd", gramPerPiece: 45 };
    expect(recipeLineMassHintGrams(line, 1)).toBeNull();
  });

  it("helt stykk uten eksplisitt masse → hel-vare-vekt × antall (skalert)", () => {
    const line = { displayUnit: "stk" as const, displayQuantity: 2, gramPerPiece: 160 };
    expect(recipeLineMassHintGrams(line, 1)).toBe(320);
    expect(recipeLineMassHintGrams(line, 0.5)).toBe(160);
  });

  it("helt stykk med eksplisitt masse → linjens canonicalGrams (foran gramPerPiece)", () => {
    const line = { displayUnit: "stk" as const, displayQuantity: 2, canonicalGrams: 120, gramPerPiece: 60 };
    expect(recipeLineMassHintGrams(line, 1)).toBe(120); // 120 g, ikke 2 × 60
  });

  it("ikke-stk-linje → ingen hint", () => {
    expect(recipeLineMassHintGrams({ displayUnit: "g", displayQuantity: 100, canonicalGrams: 100 }, 1)).toBeNull();
    expect(recipeLineMassHintGrams({ displayUnit: "ml", displayQuantity: 50 }, 1)).toBeNull();
  });
});

describe("recipeLineComplementaryAside (masse↔volum-hint, Fase 6)", () => {
  it("masse (g) med tetthet → volum i ml (skalert)", () => {
    // 90 g honning, tetthet 1,5 g/ml ⇒ 60 ml.
    expect(recipeLineComplementaryAside({ displayUnit: "g", displayQuantity: 90, densityGramPerMl: 1.5 }, 1)).toEqual({
      value: 60,
      unit: "ml",
    });
    expect(recipeLineComplementaryAside({ displayUnit: "g", displayQuantity: 90, densityGramPerMl: 1.5 }, 2)?.value).toBe(120);
  });

  it("volum (ml/ts/ss) med tetthet → masse i gram", () => {
    expect(recipeLineComplementaryAside({ displayUnit: "ml", displayQuantity: 200, densityGramPerMl: 0.9 }, 1)).toEqual({
      value: 180,
      unit: "g",
    });
    // 2 ss = 30 ml × 1 = 30 g.
    expect(recipeLineComplementaryAside({ displayUnit: "ss", displayQuantity: 2, densityGramPerMl: 1 }, 1)).toEqual({
      value: 30,
      unit: "g",
    });
  });

  it("stk → gram (samme som massehintet, ingen tetthet nødvendig)", () => {
    expect(recipeLineComplementaryAside({ displayUnit: "stk", displayQuantity: 2, gramPerPiece: 160 }, 1)).toEqual({
      value: 320,
      unit: "g",
    });
  });

  it("uten tetthet (eller ugyldig) → ingen hint for masse/volum-linjer", () => {
    expect(recipeLineComplementaryAside({ displayUnit: "g", displayQuantity: 100 }, 1)).toBeNull();
    expect(recipeLineComplementaryAside({ displayUnit: "ml", displayQuantity: 50, densityGramPerMl: 0 }, 1)).toBeNull();
  });
});

/**
 * Telte delenheter (ADR 0099): web-visningen skal bære linjens EGEN kanoniske masse (`canonicalGrams`)
 * for en `stk`-linje med eksplisitt gram, slik at «~X g»-hintet matcher massen skåringen bruker – og
 * IKKE standardvekten for den hele varen. Lasagnens «2 fedd hvitløk» (6 g, mens en hel løk er ~45 g)
 * dekker tilfellet.
 */
describe("web-visning: telt delenhet bærer egen kanonisk masse (ADR 0099)", () => {
  it("lasagnens hvitløkslinje viser countedUnit «fedd» og canonicalGrams 6, atskilt fra hel-vare-vekten", () => {
    const view = recipeViewBySlug("lasagne");
    expect(view).toBeDefined();
    const garlic = view!.ingredients.find((l) => l.ingredientId === "ing-mvt-hvitlok");
    expect(garlic).toBeDefined();
    expect(garlic!.countedUnit).toBe("fedd");
    expect(garlic!.canonicalGrams).toBe(6);
    // Standardvekt per hel vare finnes på ingrediensen, men er mye større enn delenhetens masse –
    // det er nettopp derfor gram-hintet skal bruke canonicalGrams, ikke gramPerPiece, for et fedd.
    if (garlic!.gramPerPiece !== undefined) {
      expect(garlic!.gramPerPiece).toBeGreaterThan(garlic!.canonicalGrams!);
    }
  });
});
