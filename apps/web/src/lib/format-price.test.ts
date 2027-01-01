import { describe, expect, it } from "vitest";
import {
  formatNok,
  missingPriceNote,
  priceEstimateDisplay,
  priceEstimateLabel,
  roundPriceDisplay,
} from "./format-price";

describe("roundPriceDisplay", () => {
  it("runder til to gjeldende siffer med nærmeste 5 på det andre", () => {
    expect(roundPriceDisplay(1.4)).toBeCloseTo(1.5, 6);
    expect(roundPriceDisplay(19)).toBe(20);
    expect(roundPriceDisplay(63)).toBe(65);
    expect(roundPriceDisplay(143)).toBe(150);
    expect(roundPriceDisplay(1387)).toBe(1500);
  });

  it("håndterer 0 og ugyldige tall", () => {
    expect(roundPriceDisplay(0)).toBe(0);
    expect(roundPriceDisplay(Number.NaN)).toBe(0);
  });
});

describe("formatNok", () => {
  it("viser norsk format uten unødvendige desimaler", () => {
    expect(formatNok(1.4)).toBe("1,5");
    expect(formatNok(19)).toBe("20");
    expect(formatNok(143)).toBe("150");
  });
});

describe("priceEstimateLabel", () => {
  it("viser et spenn når bånd finnes", () => {
    expect(
      priceEstimateLabel({ pricePerServingNok: 6, priceRangeLowNok: 4.2, priceRangeHighNok: 9.8 }),
    ).toBe("ca. 4—10 kr");
  });

  it("viser ett tall når bånd mangler", () => {
    expect(priceEstimateLabel({ pricePerServingNok: 6 })).toBe("ca. 6 kr");
  });

  it("kollapser til ett tall når båndet er genuint smalere enn presisjonen", () => {
    expect(
      priceEstimateLabel({ pricePerServingNok: 6, priceRangeLowNok: 5.9, priceRangeHighNok: 6.1 }),
    ).toBe("ca. 6 kr");
  });

  it("bevarer et reelt spenn som krysser en tier-grense (98–106 → 100—105, ikke kollaps)", () => {
    // Uten den finere felles skalaen ville 98,33 og 105,91 begge rundet til 100 og kollapset til
    // «ca. 100 kr» – da ser en godkjent egg-prisspenn ut som en enkeltverdi (repo-eier-rapport).
    expect(
      priceEstimateLabel({
        pricePerServingNok: 98.33,
        priceRangeLowNok: 98.33,
        priceRangeHighNok: 105.91,
      }),
    ).toBe("ca. 100—105 kr");
  });

  it("skalerer (kalori-mål) før avrunding", () => {
    // Begge ender rundes etter min-verdiens (8 → 0,5-steg) regel: 8 og 16, ikke 8 og 15 (der 16 ellers
    // ville rundet på nærmeste 50). Konsekvent skala for hele spennet.
    expect(
      priceEstimateLabel({ pricePerServingNok: 6, priceRangeLowNok: 4, priceRangeHighNok: 8 }, 2),
    ).toBe("ca. 8—16 kr");
  });

  it("returnerer null uten pris", () => {
    expect(priceEstimateLabel({})).toBeNull();
  });
});

describe("missingPriceNote", () => {
  const names = { priceMissingIngredients: ["Salt", "Pepper"] };

  it("kaller prisen et minstemål bare når en vare med oppgitt mengde mangler pris", () => {
    expect(missingPriceNote({ ...names, priceComplete: false })).toEqual({
      minimum: true,
      text: "Mangler pris for salt og pepper, så tallet er et minstemål.",
    });
    expect(missingPriceNote({ ...names, priceComplete: false, comparablePriceNok: 30 })).toEqual({
      minimum: false,
      text: "Prisen er uten salt og pepper.",
    });
  });

  it("sier ingenting når alt har pris, eller når det ikke vises noen pris", () => {
    for (const priceComplete of [true, undefined])
      expect(missingPriceNote({ priceComplete, priceMissingIngredients: [] })).toBeNull();
  });
});

describe("priceEstimateDisplay", () => {
  it("gir de samme avrundede endene som etiketten viser", () => {
    expect(
      priceEstimateDisplay({
        pricePerServingNok: 6,
        priceRangeLowNok: 4.2,
        priceRangeHighNok: 9.8,
      }),
    ).toEqual({ low: 4, high: 10 });
    expect(priceEstimateDisplay({ pricePerServingNok: 143 })).toEqual({ low: 150, high: 150 });
    expect(priceEstimateDisplay({ pricePerServingNok: 0.29 })).toEqual({ low: 0.3, high: 0.3 });
    expect(priceEstimateDisplay({})).toBeNull();
  });
});
