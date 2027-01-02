import { describe, expect, it } from "vitest";
import { isEstimatedPortion } from "./cookingFat";
import {
  isServedAlongside,
  lineGrams,
  mentionsDecoration,
  sidePortionFor,
  sidePortionNote,
  standardServingPortion,
} from "./standardPortion";
import { relativeQuantityReference } from "./quantityCrossCheck";

describe("standardporsjon for tilbehør til servering", () => {
  it("én skive loff per person fra Matvaretabellens porsjonsmål", () => {
    expect(standardServingPortion({ gramPerCountedUnit: { skive: 40 } }, 4)).toEqual({
      grams: 160,
      gramPerServing: 40,
      unitLabel: "skive",
    });
  });

  it("ett pitabrød per person når bare stykkvekt finnes", () => {
    expect(standardServingPortion({ gramPerPiece: 75 }, 2)).toEqual({
      grams: 150,
      gramPerServing: 75,
      unitLabel: "stk",
    });
  });

  it("en telt del går foran et helt stykke", () => {
    expect(
      standardServingPortion({ gramPerPiece: 500, gramPerCountedUnit: { skive: 40 } }, 1)
        ?.unitLabel,
    ).toBe("skive");
  });

  it("kildens mål «porsjon» brukes bare når varen verken har del eller stykke (#900)", () => {
    const servingPortion = { grams: 55, foodName: "Ris, polert, langkornet, tørr" };
    // 6 personer × 55 g = 330 g.
    expect(standardServingPortion({ servingPortion, densityGramPerMl: 0.8 }, 6)).toEqual({
      grams: 330,
      gramPerServing: 55,
      unitLabel: "porsjon",
      foodName: "Ris, polert, langkornet, tørr",
    });
    expect(standardServingPortion({ servingPortion, gramPerPiece: 75 }, 6)?.unitLabel).toBe("stk");
    expect(
      standardServingPortion({ servingPortion, gramPerCountedUnit: { skive: 40 } }, 6)?.unitLabel,
    ).toBe("skive");
    // En filet, stilk eller bukett er ikke en porsjon ved siden av retten (#1064).
    expect(
      standardServingPortion({ servingPortion, gramPerCountedUnit: { filet: 125 } }, 6)?.unitLabel,
    ).toBe("porsjon");
    const ambiguous = { servingPortion, gramPerCountedUnit: { skive: 40, båt: 30 } };
    expect(standardServingPortion(ambiguous, 6)).toBeNull();
  });

  it("gir null når vekten mangler eller er tvetydig", () => {
    expect(standardServingPortion(null, 4)).toBeNull();
    expect(standardServingPortion({}, 4)).toBeNull();
    expect(standardServingPortion({ gramPerCountedUnit: { skive: 40, båt: 30 } }, 4)).toBeNull();
    expect(standardServingPortion({ gramPerPiece: 75 }, 0)).toBeNull();
  });
});

describe("relative mengder (ADR 0184 pkt. 9)", () => {
  const LINES = [
    { position: 0, name: "Tomat" },
    { position: 1, name: "Basilikum" },
    { position: 3, name: "Olivenolje" },
  ];

  it("leser andelen og finner linjen teksten viser til", () => {
    expect(relativeQuantityReference("ca. ¾ av tomatens vekt", LINES)).toEqual({
      factor: 0.75,
      position: 0,
    });
    expect(relativeQuantityReference("1/2 av olivenoljen", LINES)).toEqual({
      factor: 0.5,
      position: 3,
    });
  });

  it("gir null uten andel, med flere andeler, intervall eller andel over 1", () => {
    expect(relativeQuantityReference("i skiver", LINES)).toBeNull();
    expect(relativeQuantityReference("½ av tomaten eller ¾ av basilikumen", LINES)).toBeNull();
    expect(relativeQuantityReference("½–¾ av tomatens vekt", LINES)).toBeNull();
    // Et antall er ikke en andel av vekten.
    expect(relativeQuantityReference("2 av tomatene", LINES)).toBeNull();
    // Hele tallutrykket leses: blandede tall og brøk med mellomrom tolkes ikke.
    expect(relativeQuantityReference("1 ¼ av tomatens vekt", LINES)).toBeNull();
    expect(relativeQuantityReference("1 / 2 av tomatens vekt", LINES)).toBeNull();
    expect(relativeQuantityReference("1½ av tomatens vekt", LINES)).toBeNull();
    expect(relativeQuantityReference("3/4 av tomatens vekt", LINES)).toEqual({
      factor: 0.75,
      position: 0,
    });
  });

  it("gir null når ingen eller flere linjer passer", () => {
    expect(relativeQuantityReference("¾ av agurkens vekt", LINES)).toBeNull();
    expect(
      relativeQuantityReference("¾ av tomatens vekt", [
        ...LINES,
        { position: 5, name: "Tomat, hermetisk" },
      ]),
    ).toBeNull();
  });

  it("regner linjens vekt fra kildebelagte vekter", () => {
    const tomato = { gramPerPiece: 95, gramPerCountedUnit: { skive: 13 } };
    const line = { displayQuantity: 1, displayUnit: "stk", countedUnit: null };
    expect(lineGrams(line, tomato)).toBe(95);
    expect(lineGrams({ ...line, displayQuantity: 3, countedUnit: "skive" }, tomato)).toBe(39);
    expect(lineGrams({ ...line, displayQuantity: 200, displayUnit: "g" }, null)).toBe(200);
    const potato = { gramPerPiece: 55, gramPerPieceBySize: { liten: 30, stor: 100 } };
    expect(lineGrams({ ...line, displayQuantity: 2, note: "store" }, potato)).toBe(200);
    expect(lineGrams({ ...line, displayUnit: "ss" }, { densityGramPerMl: 0.9 })).toBeCloseTo(13.5);
    expect(lineGrams({ ...line, displayUnit: "ss" }, {})).toBeNull();
    expect(lineGrams({ ...line, displayQuantity: null }, tomato)).toBeNull();
  });

  it("vekten linjen alt har i oppskriften, går foran («1 brød» på 250 g)", () => {
    const loaf = { displayQuantity: 1, displayUnit: "stk", countedUnit: "brød" };
    expect(lineGrams({ ...loaf, canonicalGrams: 250 }, null)).toBe(250);
    expect(lineGrams(loaf, { gramPerCountedUnit: { skive: 40 } })).toBeNull();
  });
});

describe("salat som tilbehør (#957)", () => {
  const SALAD = sidePortionFor("Salat")!;

  it("gjelder grønn salat, ikke retter som heter salat", () => {
    expect(SALAD).toMatchObject({ grant: "side_salad_portion", gramPerServing: 100 });
    for (const name of ["Salat", "Grønn salat", "Bladsalat, norsk, rå", "Isbergsalat"]) {
      expect(sidePortionFor(name)).toBe(SALAD);
    }
    for (const name of ["Potetsalat", "Gresk salat", "Salatdressing", "Salat nicoise", "Spinat"]) {
      expect(sidePortionFor(name)).toBeUndefined();
    }
    expect(mentionsDecoration(["Lettuce, to garnish"])).toBe(true);
    expect(mentionsDecoration(["til servering"])).toBe(false);
  });

  it("notatet sier at mengden er anslått, og bare at dressingen mangler når det er en", () => {
    const portion = "anslått mengde (kilden oppgir ingen), én vanlig porsjon per person";
    expect(sidePortionNote(SALAD, "til servering")).toBe(
      `${portion}; til servering; porsjonen er fra Helsedirektoratet`,
    );
    const dressed = sidePortionNote(SALAD, "med dressing");
    expect(dressed).toBe(
      `${portion}; med dressing; porsjonen er fra Helsedirektoratet, og dressingen er ikke regnet med`,
    );
    expect(sidePortionNote(SALAD, dressed)).toBe(dressed);
  });
});

describe("kokebanan og svarte bønner ved siden av (#1140)", () => {
  it("er 50 g av hver, en halv grønnsaksporsjon, og gjelder ikke andre bananer og bønner", () => {
    for (const name of ["Kokebanan", "Svarte bønner", "Svarte bønner, hermetiske"]) {
      expect(sidePortionFor(name)).toMatchObject({
        grant: "side_vegetable_portion",
        gramPerServing: 50,
      });
    }
    for (const name of ["Banan", "Kidneybønner", "Grønne bønner", "Svarte bønner i saus"]) {
      expect(sidePortionFor(name)).toBeUndefined();
    }
  });

  it("notatet sier at mengden er et anslag, og leses som en porsjon", () => {
    const note = sidePortionNote(sidePortionFor("Kokebanan")!, "til servering, moden");
    expect(note).toBe(
      "anslått mengde (kilden oppgir ingen), en halv grønnsaksporsjon per person; til servering, moden; porsjonen er fra Helsedirektoratet",
    );
    expect(isEstimatedPortion({ note })).toBe(true);
  });
});

describe("isServedAlongside", () => {
  it("kjenner igjen tilbehør på linjen eller i trinnet", () => {
    expect(isServedAlongside("Ris", ["ris til servering"], [])).toBe(true);
    expect(isServedAlongside("Loff", ["loff"], ["Server med loff."])).toBe(true);
    expect(isServedAlongside("Rice", ["rice"], ["Serve over rice."])).toBe(true);
  });

  it("kjenner igjen navnet fra starten av ordet, også bøyd", () => {
    expect(isServedAlongside("Ris", ["ris"], ["Server gryten med risen."])).toBe(true);
    expect(isServedAlongside("Ris, kokt", ["ris"], ["Server med ris."])).toBe(true);
    expect(isServedAlongside("Ris", ["ris"], ["Server med frisk koriander."])).toBe(false);
    expect(isServedAlongside("Ris", ["ris"], ["Server risottoen varm."])).toBe(false);
    expect(isServedAlongside("Kokt ris", ["ris"], ["Server med kokte poteter."])).toBe(false);
  });

  it("krever at varen står etter serveringsordet i samme setning", () => {
    expect(isServedAlongside("Ris", ["ris"], ["Rør inn ris og server straks."])).toBe(false);
    expect(
      isServedAlongside("Ris", ["ris"], ["Server straks. Ris som er igjen, kan fryses."]),
    ).toBe(false);
  });

  it("regner ikke det som går i retten som tilbehør (#978)", () => {
    const steps = [
      "Legg på lasagneplater og saus.",
      "La kjøle seg ned i 20 minutter før servering.",
    ];
    expect(isServedAlongside("Lasagneplater", ["lasagneplater"], steps)).toBe(false);
  });
});
