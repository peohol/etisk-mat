import { describe, expect, it } from "vitest";
import {
  mapFoodGroupAlignment,
  aggregateFoodGroupAlignment,
  FOOD_GROUP_ALIGNMENT_VALUE,
  FOOD_GROUP_ALIGNMENT_WEIGHT,
  FOOD_GROUP_ALIGNMENT_VERSION,
  type KostradFoodGroup,
} from "./foodGroupAlignment";
import { foodGroupRefinementFor, KOSTRAD_FOOD_GROUP_REFINEMENTS } from "./foodGroupRefinements";
import {
  KOSTRAD_ANCHORS,
  KOSTRAD_ANCHORS_VERSION,
  KOSTRAD_SOURCE_RECORD_ID,
  kostradAnchor,
} from "./kostradAnchors";

describe("kostråd-anker-datasett (kostrad-anchors@1.0.0)", () => {
  it("er versjonert og forankret i Helsedirektoratet (src-helsedir-kostrad)", () => {
    expect(KOSTRAD_ANCHORS_VERSION).toMatch(/^kostrad-anchors@\d+\.\d+\.\d+$/);
    expect(KOSTRAD_SOURCE_RECORD_ID).toBe("src-helsedir-kostrad");
  });

  it("bærer de 2024-oppdaterte tallene (350 g rødt kjøtt, 90 g fullkorn)", () => {
    expect(kostradAnchor("red_meat")?.target).toMatch(/350 g/);
    expect(kostradAnchor("wholegrain")?.target).toMatch(/90 g/);
    expect(kostradAnchor("vegetables_fruit_berries")?.target).toMatch(/500 g/);
    expect(kostradAnchor("fish_seafood")?.target).toMatch(/300–450 g/);
  });

  it("merker bearbeidet kjøtt som strengeste begrensning og belgvekster som oppmuntret", () => {
    expect(kostradAnchor("processed_meat")?.direction).toBe("limited");
    expect(kostradAnchor("legumes")?.direction).toBe("encouraged");
  });

  it("merker salt/sukker som håndtert i sammensetnings­modellen (ikke dobbelttelling)", () => {
    expect(kostradAnchor("salt")?.note).toMatch(/sammensetning|health@1\.2\.1/);
    expect(kostradAnchor("added_sugar")?.note).toMatch(/sammensetning|health@1\.2\.1/);
  });

  it("har unike nøkler", () => {
    const keys = KOSTRAD_ANCHORS.map((a) => a.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("mapFoodGroupAlignment (food-group-alignment@1.0.0)", () => {
  it("er versjonert med vedtatt vekt 10 %", () => {
    expect(FOOD_GROUP_ALIGNMENT_VERSION).toMatch(/^food-group-alignment@\d+\.\d+\.\d+$/);
    expect(FOOD_GROUP_ALIGNMENT_WEIGHT).toBe(10);
  });

  it("respekterer den repo-eier-bekreftede rekkefølgen (bearbeidet kjøtt lavest, belgvekster høyest)", () => {
    const order: KostradFoodGroup[] = [
      "processed_meat",
      "red_meat",
      "neutral",
      "nuts_seeds",
      "wholegrain",
      "fish_seafood",
      "vegetables_fruit_berries",
      "legumes",
    ];
    const values = order.map((g) => FOOD_GROUP_ALIGNMENT_VALUE[g]);
    const sorted = [...values].sort((a, b) => a - b);
    expect(values).toEqual(sorted);
    expect(FOOD_GROUP_ALIGNMENT_VALUE.processed_meat).toBeLessThan(
      FOOD_GROUP_ALIGNMENT_VALUE.red_meat,
    );
    expect(FOOD_GROUP_ALIGNMENT_VALUE.legumes).toBe(
      Math.max(...Object.values(FOOD_GROUP_ALIGNMENT_VALUE)),
    );
    expect(FOOD_GROUP_ALIGNMENT_VALUE.neutral).toBe(50);
  });

  it("klassifiserer entydige kategorier med full sikkerhet og riktig retning", () => {
    expect(mapFoodGroupAlignment("belgfrukt")).toMatchObject({
      group: "legumes",
      direction: "encouraged",
      confidence: 1,
    });
    expect(mapFoodGroupAlignment("grønnsak").group).toBe("vegetables_fruit_berries");
    expect(mapFoodGroupAlignment("frukt").group).toBe("vegetables_fruit_berries");
    expect(mapFoodGroupAlignment("fisk_skalldyr").group).toBe("fish_seafood");
    expect(mapFoodGroupAlignment("nøtter_frø").group).toBe("nuts_seeds");
  });

  it("ekskluderer potet fra grønnsak-ankeret (Helsedir: utenfor 500 g-anbefalingen) → nøytral", () => {
    const potet = mapFoodGroupAlignment("grønnsak", { isPotato: true });
    expect(potet).toMatchObject({
      group: "neutral",
      direction: "neutral",
      value: 50,
      confidence: 1,
    });
    expect(potet.note).toMatch(/potet/i);
    // Andre grønnsaker er fortsatt oppmuntret.
    expect(mapFoodGroupAlignment("grønnsak", { isPotato: false }).group).toBe(
      "vegetables_fruit_berries",
    );
  });

  it("regner korn som fullkorn KUN når flagget er satt; ellers nøytral uten å gjette", () => {
    expect(mapFoodGroupAlignment("korn", { wholegrain: true })).toMatchObject({
      group: "wholegrain",
      direction: "encouraged",
    });
    const refined = mapFoodGroupAlignment("korn");
    expect(refined.group).toBe("neutral");
    expect(refined.confidence).toBeLessThan(1);
    expect(refined.note).toMatch(/fullkorn ikke bekreftet/);
  });

  it("skiller rødt/bearbeidet/hvitt kjøtt; ukjent kjøtttype blir nøytral med lav sikkerhet", () => {
    expect(mapFoodGroupAlignment("kjøtt", { meatType: "processed" })).toMatchObject({
      group: "processed_meat",
      direction: "limited",
      confidence: 1,
    });
    expect(mapFoodGroupAlignment("kjøtt", { meatType: "red" })).toMatchObject({
      group: "red_meat",
      direction: "limited",
    });
    expect(mapFoodGroupAlignment("kjøtt", { meatType: "white" })).toMatchObject({
      group: "neutral",
      confidence: 1,
    });
    const unknown = mapFoodGroupAlignment("kjøtt");
    expect(unknown.group).toBe("neutral");
    expect(unknown.confidence).toBeLessThan(0.5);
    expect(unknown.note).toMatch(/kjøtttype ukjent/);
  });

  it("holder meieri/egg/fett nøytrale i v1", () => {
    for (const cat of ["meieri", "egg", "fett_olje"] as const) {
      expect(mapFoodGroupAlignment(cat)).toMatchObject({
        group: "neutral",
        direction: "neutral",
        value: 50,
      });
    }
  });

  it("knytter ikke-nøytrale signaler til et kostråd-anker (sporbarhet)", () => {
    expect(mapFoodGroupAlignment("belgfrukt").anchorKey).toBe("legumes");
    expect(kostradAnchor(mapFoodGroupAlignment("belgfrukt").anchorKey!)).toBeDefined();
    expect(mapFoodGroupAlignment("egg").anchorKey).toBeUndefined();
  });
});

describe("aggregateFoodGroupAlignment (massevektet, prinsipp 8)", () => {
  it("vekter signalet med massen, ikke naivt snitt", () => {
    // 300 g belgvekster (95) + 100 g nøytral (50) → vektet 83,75, ikke snittet 72,5.
    const agg = aggregateFoodGroupAlignment([
      { value: 95, massGrams: 300, confidence: 1 },
      { value: 50, massGrams: 100, confidence: 1 },
    ]);
    expect(agg.value).toBeCloseTo((95 * 300 + 50 * 100) / 400, 5);
    expect(agg.value).not.toBeCloseTo((95 + 50) / 2, 1);
    expect(agg.confidence).toBe(1);
    expect(agg.coverage).toBe(1);
  });

  it("rapporterer dekning mot total masse og ignorerer ikke-positiv masse", () => {
    const agg = aggregateFoodGroupAlignment(
      [
        { value: 88, massGrams: 200, confidence: 1 },
        { value: 12, massGrams: 0, confidence: 1 },
      ],
      400,
    );
    expect(agg.value).toBe(88);
    expect(agg.coverage).toBe(0.5);
  });

  it("returnerer null verdi når ingen masse", () => {
    expect(aggregateFoodGroupAlignment([])).toEqual({ value: null, confidence: 0, coverage: 0 });
  });
});

describe("kostråd-forfininger (kostrad-food-group-refinements@1.0.0)", () => {
  it("merker potet, og skiller fullkorn fra raffinert korn", () => {
    expect(foodGroupRefinementFor("ing-mvt-potet").isPotato).toBe(true);
    expect(foodGroupRefinementFor("ing-mvt-bulgurgryn").wholegrain).toBe(true);
    expect(foodGroupRefinementFor("ing-kokt-brun-ris").wholegrain).toBe(true);
    expect(foodGroupRefinementFor("ing-mvt-loff").wholegrain).toBe(false);
  });

  it("kalkun og kylling er hvitt kjøtt, og storfe er rødt", () => {
    expect(foodGroupRefinementFor("ing-kalkunkjottdeig").meatType).toBe("white");
    expect(foodGroupRefinementFor("ing-kyllingkjottdeig").meatType).toBe("white");
    expect(foodGroupRefinementFor("ing-entrecote").meatType).toBe("red");
    expect(foodGroupRefinementFor("ing-kjottdeig").meatType).toBe("red");
  });

  it("saltet og røkt svin er bearbeidet kjøtt", () => {
    expect(foodGroupRefinementFor("ing-rokt-svinenakke").meatType).toBe("processed");
    expect(foodGroupRefinementFor("ing-kokt-bayonneskinke").meatType).toBe("processed");
    expect(foodGroupRefinementFor("ing-bacon").meatType).toBe("processed");
  });

  it("gir tom forfining for ukjent ingrediens (klassifiseres fra kategori alene)", () => {
    expect(foodGroupRefinementFor("ing-ukjent")).toEqual({});
  });

  it("forfiningene gir forventet klassifisering når brukt sammen med kategori", () => {
    expect(
      mapFoodGroupAlignment("grønnsak", KOSTRAD_FOOD_GROUP_REFINEMENTS["ing-mvt-potet"]).group,
    ).toBe("neutral");
    expect(
      mapFoodGroupAlignment("korn", KOSTRAD_FOOD_GROUP_REFINEMENTS["ing-mvt-bulgurgryn"]).group,
    ).toBe("wholegrain");
    expect(
      mapFoodGroupAlignment("korn", KOSTRAD_FOOD_GROUP_REFINEMENTS["ing-mvt-loff"]).group,
    ).toBe("neutral");
  });
});
