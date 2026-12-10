import { describe, expect, it } from "vitest";
import {
  FRYING_OIL_UPTAKE_STUDIES,
  friedLines,
  fryingOilGrams,
  fryingOilUptakeStudy,
  mentionsDeepFrying,
} from "./fryingOilUptake";

const line = (position: number, note: string | null = null, optional = false) => ({
  position,
  note,
  optional,
});

describe("olje til frityr (ADR 0184 pkt. 11)", () => {
  it("finner studien bare for retten den gjelder", () => {
    expect(fryingOilUptakeStudy("Falafel")?.id).toBe("angor-2023-falafel");
    expect(fryingOilUptakeStudy("Hjemmelagde falafler med tahini")?.id).toBe("angor-2023-falafel");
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
    expect(friedLines(lines, 3).map((item) => item.position)).toEqual([0, 1]);
  });

  it("regner oljen som andel av rå vekt, i hele gram", () => {
    const [study] = FRYING_OIL_UPTAKE_STUDIES;
    expect(fryingOilGrams(study!, 700)).toBe(168);
    expect(fryingOilGrams(study!, 0)).toBeNull();
    expect(fryingOilGrams({ ...study!, oilFractionOfFried: 1.2 }, 700)).toBeNull();
  });

  it("ser «frityr» i linjens tekst", () => {
    expect(mentionsDeepFrying(["til frityrsteking (solsikke- eller maisolje)"])).toBe(true);
    expect(mentionsDeepFrying(["til steking"])).toBe(false);
  });
});
