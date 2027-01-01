import { expect, it } from "vitest";
import { describeChanges } from "./agent-changes";

const row = (planned_on: string, recipe_id: string, rest = {}) => ({
  planned_on,
  recipe_id,
  locked: false,
  leftovers_of: null,
  ...rest,
});

it("sier hva som er gjort med hver rett, i rekkefølgen dagene kommer", () => {
  const lines = describeChanges(
    {
      before: {
        a: row("2027-01-04", "fisk"),
        b: row("2027-01-08", "pizza", { locked: true }),
        c: row("2027-01-06", "fisk", { leftovers_of: "a" }),
      },
      after: {
        a: row("2027-01-04", "gryte"),
        b: row("2027-01-09", "pizza"),
        d: row("2027-01-05", "suppe"),
      },
    },
    (id) => id.toUpperCase(),
    "2027-01-04",
  );
  expect(lines).toEqual([
    "Byttet «FISK» med «GRYTE» i dag",
    "La inn «SUPPE» i morgen",
    "Tok bort rester av «FISK» onsdag 6. januar",
    "Flyttet «PIZZA» fra fredag 8. januar til lørdag 9. januar",
    "Låste opp «PIZZA»",
  ]);
});
