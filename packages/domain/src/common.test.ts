import { describe, expect, it } from "vitest";
import {
  foldDiacritics,
  foldForNameMatch,
  Id,
  ingredientNamePattern,
  isFixtureId,
  isUuid,
  norwegianStemPattern,
  Uuid,
} from "./common";

const UUID = "550e8400-e29b-41d4-a716-446655440000";

describe("ID-strategi", () => {
  it("Uuid godtar en gyldig UUID og avviser lesbar fixture-id", () => {
    expect(Uuid.safeParse(UUID).success).toBe(true);
    expect(Uuid.safeParse("ing-rapsolje").success).toBe(false);
  });

  it("Id (bred) godtar både UUID og lesbar fixture-id (bakoverkompatibel)", () => {
    expect(Id.safeParse(UUID).success).toBe(true);
    expect(Id.safeParse("ing-rapsolje").success).toBe(true);
  });

  it("isUuid skiller UUID fra fixture-id", () => {
    expect(isUuid(UUID)).toBe(true);
    expect(isUuid("ing-rapsolje")).toBe(false);
  });

  it("isFixtureId gjenkjenner lesbare id-er, men ikke UUID-er eller ugyldige strenger", () => {
    expect(isFixtureId("recipe-eggerore-gulrot")).toBe(true);
    expect(isFixtureId("src-rec-1")).toBe(true);
    expect(isFixtureId(UUID)).toBe(false);
    expect(isFixtureId("Ugyldig ID")).toBe(false);
  });
});

describe("norwegianStemPattern (bøynings-tolerant matching, ADR 0091)", () => {
  /** Hjelper: test mot diakritikk-foldet, lowercaset navn (slik konsumentene bruker det). */
  const hit = (re: RegExp, name: string) => re.test(foldDiacritics(name.toLowerCase()));

  it("matcher grunnform og regelrette norske bøyninger (flertall/bestemt form)", () => {
    const pattern = norwegianStemPattern("kikert|linse|bonne|ert");
    expect(hit(pattern, "kikert")).toBe(true);
    expect(hit(pattern, "kikerter")).toBe(true); // flertall
    expect(hit(pattern, "linser")).toBe(true);
    expect(hit(pattern, "bønner")).toBe(true); // foldes til bonner
    expect(hit(pattern, "erten")).toBe(true); // bestemt form
  });

  it("er avgrenset: en stamme sluker ikke en ny ordstamme (rutings-bevaring)", () => {
    // «kål» skal IKKE matche «kålrot» – «rot» er ingen bøyningsendelse. Dette er invarianten som
    // bevarer spesifikk→generell-rekkefølgen i nøkkelordlistene (ADR 0091).
    const pattern = norwegianStemPattern("kal");
    expect(hit(pattern, "kal")).toBe(true);
    expect(hit(pattern, "kalrot")).toBe(false);
  });

  it("utelater genitiv-`s`, så «sau» ikke sluker «saus»", () => {
    const pattern = norwegianStemPattern("sau");
    expect(hit(pattern, "sau")).toBe(true);
    expect(hit(pattern, "sauer")).toBe(true);
    expect(hit(pattern, "saus")).toBe(false);
  });
});

describe("ingredientNamePattern", () => {
  const mentions = (name: string, text: string) =>
    ingredientNamePattern(name)!.test(foldForNameMatch(text));

  it("finner ingrediensen i bøyd form og ser bort fra det etter komma", () => {
    expect(mentions("Olivenolje, ekstra virgin", "Hell over olivenoljen.")).toBe(true);
    expect(mentions("Rødløk", "Ha i rødløken.")).toBe(true);
    expect(mentions("Løk", "Ha i rødløken.")).toBe(false);
    expect(mentions("Kål", "Skrell kålroten.")).toBe(false);
    expect(ingredientNamePattern("–")).toBeUndefined();
  });
});
