import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addDays, unitCount, usePackages } from "@etisk-mat/domain";
import { keepsDaysOf } from "@/data/quantity-rules";
import { FASIT_DIR, committedSiteViews } from "@/lib/committed-basis";
import { stockOf } from "@/lib/shopping-list/packaged";
import { calendarTrips, itemsOf } from "@/lib/shopping-list/trips";
import { packagesOf } from "./packages";

/* Menyene Kunnskap har regnet for hånd, fra de ekte oppskriftene, pakningene og dagene (#1068). */

interface Case {
  id: string;
  vare: string;
  pakning: number;
  dager: number | null;
  bruk: { dag: number; rett: string; porsjoner: number; mengde: number }[];
  kjop: number;
  rest: number;
  restVedSlutt: { mengde: number; brukesTilDag: number } | null;
}
const { prover } = JSON.parse(
  readFileSync(`${FASIT_DIR}pakker-og-holdbarhet/menyer.json`, "utf8"),
) as { prover: Case[] };
const views = new Map(committedSiteViews().map((view) => [view.title, view]));
const alone = { sidesOf: () => undefined, portionOf: () => undefined };

/** Det retten bruker av varen, i pakker, med nøyaktige mengder. */
const needIn = ({ rett, porsjoner }: Case["bruk"][number], vare: string) =>
  packagesOf(
    views.get(rett)!,
    { recipeId: views.get(rett)!.id, meal: "middag", sides: null, leftoversOf: null },
    porsjoner,
    alone,
    null,
    { keepsDaysOf, pantry: new Set(), quantityMode: "exact" },
  ).get(vare);

describe("fasit for åpnede pakker", () => {
  it("har både varer vi vet hvor lenge holder, og en vi ikke vet det om", () => {
    expect(prover.filter(({ dager }) => dager !== null).length).toBeGreaterThan(0);
    expect(prover.filter(({ dager }) => dager === null).length).toBeGreaterThan(0);
  });

  it.each(prover)("$id", ({ vare, pakning, dager, bruk, kjop, rest, restVedSlutt }) => {
    expect(keepsDaysOf(vare) ?? null).toBe(dager);
    const needs = bruk.map((use) => needIn(use, vare));
    // Uten et tall for holdbarheten følges ikke varen, så ingen rest blir planlagt.
    if (dager === null) return expect(needs).toEqual(bruk.map(() => undefined));

    expect(needs.map((need) => need!.amount * pakning)).toEqual(
      bruk.map(({ mengde }) => expect.closeTo(mengde, 1)),
    );
    const uses = needs.map((need, index) => ({ day: bruk[index]!.dag, amount: need!.amount }));
    const used = usePackages(uses, stockOf({ shortfall: 0 }, dager));
    expect(used.buy * pakning).toBeCloseTo(kjop);
    expect(used.left * pakning).toBeCloseTo(rest, 1);
    expect(used.open!.amount * pakning).toBeCloseTo(restVedSlutt!.mengde, 1);
    expect(used.open!.until).toBe(restVedSlutt!.brukesTilDag);
  });

  it("gir samme kjøp og rester på handlelista, uten væsken i boksen", () => {
    const today = "2027-01-04";
    const { vare, bruk, pakning, kjop } = prover.find(({ id }) => id === "kikerter-for-sent")!;
    const [trip] = calendarTrips({
      today,
      weekdays: [],
      dishes: bruk.map(({ dag, rett, porsjoner }, index) => ({
        id: `${index}`,
        date: addDays(today, dag),
        meal: "middag",
        recipeId: views.get(rett)!.id,
        locked: false,
        cooked: null,
        portions: { servings: porsjoner, eating: null, leftovers: [] },
        sides: null,
        leftoversOf: null,
      })),
      recipeById: new Map([...views.values()].map((view) => [view.id, view])),
      purchases: [],
      pantry: new Set(),
      keepsDaysOf,
      quantityMode: "exact",
    });
    const item = itemsOf(trip!.list).find(({ ingredientId }) => ingredientId === vare)!;
    expect(unitCount(item.purchase!) * pakning).toBeCloseTo(kjop);
    // Boksen fra dag 0 er for gammel etter dag 2, og den fra dag 3 etter dag 5.
    expect(
      trip!.surplus
        .filter(({ ingredientId }) => ingredientId === vare)
        .map(({ amount, until }) => [Math.round(amount.quantity), amount.isDrained, until]),
    ).toEqual([
      [108, true, addDays(today, 2)],
      [137, true, addDays(today, 5)],
    ]);
  });
});
