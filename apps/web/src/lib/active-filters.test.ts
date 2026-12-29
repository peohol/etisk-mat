import { describe, expect, it } from "vitest";
import { activeFilters, type FilterState } from "./active-filters";
import { DEFAULT_FILTERS } from "./recipe-list";

const NONE: FilterState = {
  filters: DEFAULT_FILTERS,
  targetKcal: null,
  excludedAllergens: [],
  excludedIngredientIds: [],
};
const ALL: FilterState = {
  filters: {
    categories: { meals: ["middag"], servingRoles: ["hovedrett"], dishTypes: ["suppe"] },
    diet: "vegansk",
    minHealth: 50,
    minEnvironment: 55,
    minWelfare: 60,
    minEthics: 65,
  },
  targetKcal: 600,
  excludedAllergens: ["melk"],
  excludedIngredientIds: ["i1"],
};
const names = new Map([["i1", "Koriander"]]);

describe("filtrene som er på", () => {
  it("viser ingenting uten valg", () => {
    expect(activeFilters(NONE, names)).toEqual([]);
  });

  it("gir ett merke per valg, med verdien for minsteskårene", () => {
    expect(activeFilters(ALL, names).map(({ label }) => label)).toEqual([
      "Vegansk",
      "Middag",
      "Hovedrett",
      "Suppe",
      "Helse minst 50",
      "Miljø minst 55",
      "Dyrevelferd minst 60",
      "Etikk minst 65",
      "600 kcal",
      "Uten melk (inkl. laktose)",
      "Uten koriander",
    ]);
  });

  it("dekker hvert felt i filteret", () => {
    // Et nytt filter må få en verdi i ALL (typen krever det), og da feiler denne til det også får et merke.
    let state = ALL;
    for (let left = activeFilters(ALL, names).length; left > 0; left--) {
      const [first] = activeFilters(state, names);
      state = { ...state, ...first?.removal };
      expect(activeFilters(state, names)).toHaveLength(left - 1);
    }
    expect(state).toEqual(NONE);
  });
});
