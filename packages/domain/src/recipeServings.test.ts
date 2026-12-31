import { describe, expect, it } from "vitest";
import { PORTION_REFERENCE_VERSION } from "./portionReference";
import type { Recipe } from "./recipe";
import type { SourceServings } from "./recipePortions";
import {
  hasUndecidedServings,
  withApprovedServingsEstimate,
  isReadyForCatalog,
  servingsForRange,
  servingsMismatch,
  sourceServings,
  unsupportedServingsReason,
  withPortions,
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

  it("tar ikke et tall som er en del av noe annet, for antallet", () => {
    const text = "Recipe no. 12b";
    expect(unsupportedServingsReason({ servings: 12, servingsText: text }, text)).toContain(
      "oppgir ikke det tallet",
    );
  });

  it("krever at et intervall står uten antall, så koden regner det ut", () => {
    const source = "| Servings = 6–8 |";
    expect(unsupportedServingsReason({ servingsText: "Servings = 6–8" }, source)).toBeNull();
    for (const servings of [6, 7, 8]) {
      expect(
        unsupportedServingsReason({ servings, servingsText: "Servings = 6–8" }, source),
      ).toContain('Utelat "servings"');
    }
  });

  it("godtar et eksakt tall som står sammen med et intervall", () => {
    const text = "Serves 4 (6–8 as a starter)";
    expect(unsupportedServingsReason({ servings: 4, servingsText: text }, text)).toBeNull();
  });

  it.each([
    "Serves many",
    "Serves 4",
    "Serves 4–4",
    "Serves 2–3 or 6–8",
    "Serves 4 (6–8 as a starter)",
    "Serves four (6–8 as a starter)",
    "Serves 4, ready in 10–15 minutes",
    "Yield: 1 loaf (8–10 slices)",
  ])("avviser «%s» uten antall, og regner ikke ut noe av det", (text) => {
    expect(unsupportedServingsReason({ servingsText: text }, text)).toContain("intervall");
    expect(sourceServings({ servingsText: text })).toBeNull();
  });

  it.each(["Serves 6–8", "servings=6–8", "Servings=    2-3"])("godtar «%s» uten antall", (text) => {
    expect(unsupportedServingsReason({ servingsText: text }, text)).toBeNull();
  });
});

describe("intervall av porsjoner (#674)", () => {
  // Fasit etter repo-eiers regel: midten, rundet opp.
  it.each([
    [1, 2, 2],
    [2, 3, 3],
    [4, 6, 5],
    [6, 8, 7],
    [4, 8, 6],
  ])("regner %i–%i som %i", (min, max, servings) => {
    expect(servingsForRange({ min, max })).toBe(servings);
  });

  it.each(["Servings = 1–2", "Servings=    1-2", "serves 1 to 2", "1 – 2 porsjoner"])(
    "leser «%s»",
    (servingsText) => {
      expect(sourceServings({ servingsText })).toEqual({ servings: 2, range: { min: 1, max: 2 } });
    },
  );

  it("lar et eksakt tall gå foran, og sier fra når antallet mangler", () => {
    expect(sourceServings({ servings: 4, servingsText: "Serves 4 (6–8 as a starter)" })).toEqual({
      servings: 4,
    });
    expect(sourceServings({})).toBeNull();
  });
});

describe("antallets opprinnelse i oppskriften (#674)", () => {
  const recipe = {
    servings: 4,
    status: "published",
    categories: { meals: [], servingRoles: ["hovedrett"], dishTypes: [] },
    ingredients: [],
  } as unknown as Recipe;
  /** Oppskriften når kilden oppgir de fire porsjonene. */
  const fromSource = { ...recipe, portions: { source: { servings: 4 } } };

  it("merker et anslag, og fjerner merket når kilden oppgir antallet", () => {
    const marked = withServingsOrigin(recipe, {});
    expect(marked.servingsNotInSource).toBe(true);
    expect(withServingsOrigin(marked, { servings: 4 })).toEqual(fromSource);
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
    expect(isReadyForCatalog({ ...recipe, status: "draft" })).toBe(false);
  });

  it("holder en oppskrift uten serveringsrolle ute av katalogen, men måltid og rettstype kan mangle (#825)", () => {
    const noRole = { meals: ["middag" as const], servingRoles: [], dishTypes: ["suppe" as const] };
    for (const categories of [undefined, noRole]) {
      expect(isReadyForCatalog({ ...recipe, categories })).toBe(false);
    }
  });

  it("glemmer godkjenningen når oppskriften standardiseres på nytt", () => {
    const approved = withApprovedServingsEstimate(recipe, 6);
    expect(hasUndecidedServings(withServingsOrigin(approved, {}))).toBe(true);
    expect(withServingsOrigin({ ...approved, servings: 4 }, { servings: 4 })).toEqual(fromSource);
  });

  it("tar med kildens intervall, uten at antallet er et anslag som må kontrolleres", () => {
    const estimate = withServingsOrigin(recipe, {});
    const ranged = withServingsOrigin(estimate, { servingsText: "Serves 6–8" });
    const range = { min: 6, max: 8 };
    expect(ranged).toEqual({
      ...recipe,
      servings: 7,
      servingsRange: range,
      portions: { source: { text: "Serves 6–8", range } },
    });
    expect(isReadyForCatalog(ranged)).toBe(true);
    expect(withServingsOrigin({ ...ranged, servings: 4 }, { servings: 4 })).toEqual(fromSource);
  });

  describe("når standardporsjonene er vurdert", () => {
    const reviewed = (servings: number, source: SourceServings) =>
      withPortions(recipe, {
        source,
        review: {
          servings,
          reason: "Test.",
          certainty: "høy",
          reference: PORTION_REFERENCE_VERSION,
        },
      });

    it("viser kildens intervall bare når antallet ligger i det", () => {
      const source = { text: "Serves 6–8", range: { min: 6, max: 8 } };
      expect(reviewed(7, source).servingsRange).toEqual(source.range);
      const outside = reviewed(4, source);
      expect(outside.servings).toBe(4);
      expect(outside.servingsRange).toBeUndefined();
      expect(outside.portions?.source).toEqual(source);
    });

    it("er antallet et godkjent anslag bare når kilden ikke oppgir noe", () => {
      expect(reviewed(4, { text: "Serves 2", servings: 2 }).servingsNotInSource).toBeUndefined();
      const units = { units: { count: 3, countMin: 2, label: "skiver" } };
      expect(reviewed(2, units)).toMatchObject({
        servingsNotInSource: true,
        servingsEstimateApproved: true,
      });
    });

    it("gjelder antallet også når samme kilde leses på nytt", () => {
      const before = reviewed(4, { text: "servings = 2", servings: 2 });
      // Modellen gir alltid kildens antall.
      const again = { ...before, servings: 2 };
      expect(withServingsOrigin(again, { servingsText: "servings  = 2", servings: 2 })).toEqual(
        before,
      );
      expect(withServingsOrigin(again, { servings: 2 })).toEqual(before);
    });

    it("gjelder kildens antall når kilden sier noe nytt, og vurderingen er utdatert", () => {
      const standardized = {
        ...reviewed(4, { text: "servings = 2", servings: 2 }),
        servings: 6,
      };
      const changed = withServingsOrigin(standardized, {
        servingsText: "servings = 6",
        servings: 6,
      });
      expect(changed.servings).toBe(6);
      expect(changed.portions?.source).toEqual({ text: "servings = 6", servings: 6 });
      expect(changed.portions?.review?.servings).toBe(4);
    });

    it("beholder tolkningen av enheter, men et anslag må godkjennes på nytt", () => {
      const source = {
        text: "Servings=    2-3",
        units: { count: 3, countMin: 2, label: "skiver" },
      };
      const again = withServingsOrigin(
        { ...reviewed(2, source), servings: 3 },
        { servingsText: "Servings= 2-3" },
      );
      expect(again).toMatchObject({ servings: 2, servingsNotInSource: true, portions: { source } });
      expect(again.servingsRange).toBeUndefined();
      expect(hasUndecidedServings(again)).toBe(true);
    });
  });

  it("melder avvik bare når kilden oppgir et annet antall", () => {
    expect(servingsMismatch({ servings: 6 }, recipe)).toContain("6 porsjoner");
    expect(servingsMismatch({ servings: 4 }, recipe)).toBeNull();
    expect(servingsMismatch({ servingsText: "Serves 6–8" }, recipe)).toContain("7 porsjoner");
    expect(servingsMismatch({ servingsText: "Serves 3–5" }, recipe)).toBeNull();
    expect(servingsMismatch({}, recipe)).toBeNull();
  });
});
