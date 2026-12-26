import { describe, expect, it } from "vitest";
import type { Recipe } from "./recipe";
import {
  hasUndecidedServings,
  withApprovedServingsEstimate,
  isReadyForCatalog,
  servingsMismatch,
  unsupportedServingsReason,
  withServingsOrigin,
} from "./recipeServings";

describe("unsupportedServingsReason (#674)", () => {
  it.each([
    [4, "Serves 4", "<p>Serves <b>4</b></p>"],
    [4, "Serves four", "This dish serves four."],
    [6, "Til 6 porsjoner", "Til 6&nbsp;porsjoner"],
    [8, "Servings = 8", "{{recipe summary | Servings = 8 | Time = 20}}"],
  ])("godtar %s når kilden sier «%s»", (servings, servingsText, source) => {
    expect(unsupportedServingsReason({ servings, servingsText }, source)).toBeNull();
  });

  it("godtar at antallet er utelatt", () => {
    expect(unsupportedServingsReason({}, "Ingen opplysning")).toBeNull();
  });

  it("avviser et antall uten kildetekst", () => {
    expect(unsupportedServingsReason({ servings: 4 }, "Serves 4")).toContain("servingsText");
  });

  it("avviser en tekst som ikke står i kilden", () => {
    const extract = { servings: 4, servingsText: "Serves 4" };
    expect(unsupportedServingsReason(extract, "Serves 40 people")).toContain("ikke ordrett");
  });

  it("avviser et annet tall enn kilden oppgir", () => {
    const extract = { servings: 6, servingsText: "Servings = 8" };
    expect(unsupportedServingsReason(extract, "Servings = 8")).toContain("oppgir ikke det tallet");
  });
});

describe("antallets opprinnelse i oppskriften (#674)", () => {
  const recipe = { servings: 4, status: "published", ingredients: [] as unknown } as Recipe;

  it("merker et anslag, og fjerner merket når kilden oppgir antallet", () => {
    const marked = withServingsOrigin(recipe, {});
    expect(marked.servingsNotInSource).toBe(true);
    expect(withServingsOrigin(marked, { servings: 4 })).toEqual(recipe);
  });

  it("holder et anslag ute av katalogen til det er godkjent", () => {
    expect(isReadyForCatalog(recipe)).toBe(true);
    const estimate = withServingsOrigin(recipe, {});
    expect(hasUndecidedServings(estimate)).toBe(true);
    expect(isReadyForCatalog(estimate)).toBe(false);
    const approved = withApprovedServingsEstimate(estimate, 6);
    expect(approved).toMatchObject({ servings: 6, servingsNotInSource: true });
    expect(hasUndecidedServings(approved)).toBe(false);
    expect(isReadyForCatalog(approved)).toBe(true);
    expect(isReadyForCatalog({ status: "draft" })).toBe(false);
  });

  it("glemmer godkjenningen når oppskriften standardiseres på nytt", () => {
    const approved = withApprovedServingsEstimate(recipe, 6);
    expect(hasUndecidedServings(withServingsOrigin(approved, {}))).toBe(true);
    expect(withServingsOrigin({ ...approved, servings: 4 }, { servings: 4 })).toEqual(recipe);
  });

  it("melder avvik bare når kilden oppgir et annet antall", () => {
    expect(servingsMismatch({ servings: 6 }, recipe)).toContain("6 porsjoner");
    expect(servingsMismatch({ servings: 4 }, recipe)).toBeNull();
    expect(servingsMismatch({}, recipe)).toBeNull();
  });
});
