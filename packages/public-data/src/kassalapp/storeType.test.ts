import { describe, expect, it } from "vitest";
import { selectCountedOffers, storeTypeOf } from "./storeType";

const offer = (code: string, date: string | null) => ({ store: { name: code, code }, date });
type Offer = ReturnType<typeof offer>;
const select = (...offers: Offer[]) => {
  const now = "2027-01-01T12:00:00Z";
  const result = selectCountedOffers(offers, {
    priceDate: (o) => o.date,
    storeType: storeTypeOf,
    now,
  });
  const codes = (rows: Offer[]) => rows.map((o) => o.store.code);
  return [codes(result.counted), codes(result.outdated), codes(result.notGrocery)];
};

describe("selectCountedOffers", () => {
  it("bruker bare dagligvare når varen har fersk pris der (#641)", () => {
    expect(select(offer("HOLDBART", "2026-12-30"), offer("MENY_NO", "2026-12-20"))).toEqual([
      ["MENY_NO"],
      [],
      ["HOLDBART"],
    ]);
  });

  it("siler bort gamle priser før dagligvare går foran (#640)", () => {
    expect(select(offer("MENY_NO", "2023-05-02"), offer("ENGROSSNETT_NO", "2026-12-30"))).toEqual([
      ["ENGROSSNETT_NO"],
      ["MENY_NO"],
      [],
    ]);
  });

  it("en ukjent butikk teller bare når varen mangler dagligvarepris", () => {
    expect(select(offer("NY_BUTIKK", "2026-12-30"))).toEqual([["NY_BUTIKK"], [], []]);
    expect(select(offer("NY_BUTIKK", "2026-12-30"), offer("KIWI", "2026-12-30"))).toEqual([
      ["KIWI"],
      [],
      ["NY_BUTIKK"],
    ]);
  });
});
