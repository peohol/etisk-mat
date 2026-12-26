import { describe, expect, it } from "vitest";
import { currentPriceDate, KassalappProduct } from "./api";
import { isYearOldPrice, splitByFreshness } from "./priceFreshness";

/** Datoene er Kassalapps egne for Meierismør 500g Tine (7038010010187) 26.12.2026. */
const BUTTER = [
  { store: "Joker", date: "2026-12-25T08:00:14.000000Z" },
  { store: "Coop", date: "2023-01-30T09:00:47.000000Z" },
  { store: "SPAR", date: "2026-12-25T08:00:59.000000Z" },
  { store: "KIWI", date: "2023-04-14T07:00:53.000000Z" },
];
const split = (offers: Array<{ store: string; date: string | null }>) => {
  const { fresh, outdated } = splitByFreshness(offers, (offer) => offer.date);
  return [fresh.map((o) => o.store), outdated.map((o) => o.store)];
};

describe("ferske og gamle butikkpriser (#640)", () => {
  it("butikker Kassalapp ikke lenger følger, teller ikke når andre har fersk pris", () => {
    expect(split(BUTTER)).toEqual([
      ["Joker", "SPAR"],
      ["Coop", "KIWI"],
    ]);
  });

  it("grensen er 90 døgn før den nyeste prisen", () => {
    const at = (store: string, date: string) => ({ store, date });
    expect(
      split([
        at("nyest", "2026-12-25T08:00:00Z"),
        at("90 døgn", "2026-09-26T08:00:00Z"),
        at("litt eldre", "2026-09-26T07:59:59Z"),
      ]),
    ).toEqual([["nyest", "90 døgn"], ["litt eldre"]]);
  });

  it("er alle gamle, brukes de nyeste av dem; ukjent dato regnes som gammel", () => {
    const old = BUTTER.filter(({ date }) => date.startsWith("2023"));
    expect(split([...old, { store: "uten dato", date: null }])).toEqual([
      ["Coop", "KIWI"],
      ["uten dato"],
    ]);
  });

  it("finnes ingen datoer, teller alle butikkene", () => {
    const undated = BUTTER.map(({ store }) => ({ store, date: null }));
    expect(split(undated)).toEqual([["Joker", "Coop", "SPAR", "KIWI"], []]);
  });

  it("leser datoen fra strekkodeoppslag og fra søk, og sier null når den mangler", () => {
    const date = (fields: object) =>
      currentPriceDate(KassalappProduct.parse({ name: "Vare", ...fields }));
    expect(date({ current_price: { price: 53.9, date: "2023-01-30T09:00:47.000000Z" } })).toBe(
      "2023-01-30T09:00:47.000Z",
    );
    expect(
      date({
        current_price: 69.9,
        price_history: [
          { price: 69.9, date: "2026-12-24T08:00:14.000000Z" },
          { price: 69.9, date: "2026-12-25T08:00:14.000000Z" },
        ],
      }),
    ).toBe("2026-12-25T08:00:14.000Z");
    expect(date({ current_price: 69.9 })).toBeNull();
    expect(date({ current_price: { price: 69.9, date: "ugyldig" } })).toBeNull();
  });

  it("leseren varsles først når prisen er over ett år gammel", () => {
    const now = new Date("2026-12-26T12:00:00Z");
    expect(isYearOldPrice("2023-04-14T07:00:53Z", now)).toBe(true);
    expect(isYearOldPrice("2026-08-24T12:00:00Z", now)).toBe(false);
    expect(isYearOldPrice(null, now)).toBe(false);
  });
});
