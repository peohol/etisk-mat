import { describe, expect, it } from "vitest";
import {
  FRYING_OIL_UPTAKE_STUDIES,
  friedLines,
  fryingOilGrams,
  fryingOilUptakeStudy,
  mentionsDeepFrying,
  sourceStatesFryingFatQuantity,
} from "./fryingOilUptake";

const line = (
  position: number,
  note: string | null = null,
  optional = false,
  section: string | null = null,
) => ({ position, note, optional, section });

describe("olje til frityr (ADR 0184 pkt. 11)", () => {
  it("finner studien bare for retten den gjelder", () => {
    expect(fryingOilUptakeStudy("Falafel")?.id).toBe("angor-2023-falafel");
    expect(fryingOilUptakeStudy("Hjemmelagde falafler med tahini")?.id).toBe("angor-2023-falafel");
    expect(fryingOilUptakeStudy("Søtpotetfries med lønnesirup")?.id).toBe(
      "mvt-06.738-sotpotetfries",
    );
    expect(fryingOilUptakeStudy("Pommes frites")).toBeNull();
  });

  it("krever nøyaktig én studie som treffer tittelen", () => {
    const [study] = FRYING_OIL_UPTAKE_STUDIES;
    expect(fryingOilUptakeStudy("Falafel", [study!, { ...study!, id: "annen" }])).toBeNull();
  });

  it("teller ikke oljen, valgfrie linjer eller tilbehør med fast formulering", () => {
    const lines = [
      line(0),
      line(1, "finhakket"),
      line(2, null, true),
      line(3, "til frityrsteking"),
      line(4, "til servering"),
      line(5, "Etter smak"),
    ];
    expect(friedLines(lines, 3)?.map((item) => item.position)).toEqual([0, 1]);
  });

  it("gir ingen linjer når oppskriften har flere seksjoner (f.eks. egen saus)", () => {
    const lines = [
      line(0, null, false, "Falafel"),
      line(1, null, false, "Tahinisaus"),
      line(2, "til frityr", false, "Falafel"),
    ];
    expect(friedLines(lines, 2)).toBeNull();
    expect(
      friedLines([line(0), line(1, null, false, "Saus"), line(2, "til frityr")], 2),
    ).toBeNull();
  });

  it("regner oljen som andel av rå vekt, i hele gram", () => {
    const [study] = FRYING_OIL_UPTAKE_STUDIES;
    expect(fryingOilGrams(study!, 700)).toBe(168);
    expect(fryingOilGrams(study!, 0)).toBeNull();
    expect(fryingOilGrams({ ...study!, oilFraction: 1.2 }, 700)).toBeNull();
  });

  it("regner opptaket for søtpotet per rå vekt, fra Matvaretabellens tall (#751)", () => {
    const study = fryingOilUptakeStudy("Søtpotetfries")!;
    // Regnet for hånd fra 06.738 (39 g vann, 16,2 g fett) og 06.136 (79 g vann, 0,1 g fett):
    // tørrstoff 44,8 og 20,9 g → 46,65 g ferdig vare per 100 g rå → 7,56 g fett − 0,1 g = 7,46 g.
    expect(study).toMatchObject({ basis: "raw", oilFraction: 0.075, standIn: true });
    // 4 stk × 130 g = 520 g → 39 g, ikke 16,2 % av rå vekt (84 g).
    expect(fryingOilGrams(study, 520)).toBe(39);
  });

  it("ser «frityr» i linjens tekst", () => {
    expect(mentionsDeepFrying(["til frityrsteking (solsikke- eller maisolje)"])).toBe(true);
    expect(mentionsDeepFrying(["Oil for deep-frying"])).toBe(true);
    expect(mentionsDeepFrying(["til steking"])).toBe(false);
  });
});

describe("kildens egen mengde fett til steking", () => {
  it("kjenner igjen en oppgitt mengde, også i ikke-metriske mål", () => {
    expect(
      sourceStatesFryingFatQuantity([
        "2 cups (480 g) chickpeas, drained",
        "½ cup vegetable oil (sunflower or corn oil) for frying",
      ]),
    ).toBe(true);
    expect(sourceStatesFryingFatQuantity(["2 dl rapsolje til steking"])).toBe(true);
  });

  it("gir false når kilden bare sier olje til frityr uten mengde", () => {
    expect(sourceStatesFryingFatQuantity(["Vegetable oil, for deep frying"])).toBe(false);
    expect(sourceStatesFryingFatQuantity(["Olje til frityrsteking"])).toBe(false);
    expect(sourceStatesFryingFatQuantity(["2 ss olivenolje", "1 løk"])).toBe(false);
  });
});
