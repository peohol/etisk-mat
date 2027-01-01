import { beforeEach, describe, expect, it, vi } from "vitest";

/** Radene i tabellen. Den falske klienten filtrerer på `status`, som databasen gjør. */
let rows: Array<Record<string, string>> | "feil" = [];

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: async (column: string, value: string) =>
          rows === "feil"
            ? { data: null, error: { message: "nede" } }
            : { data: rows.filter((row) => row[column] === value), error: null },
      }),
    }),
  }),
}));

import { loadClosedGapKeys, loadClosedGapReasons } from "./gap-not-applicable";

const mark = (ingredient_id: string, dimension: string, reason: string, status = "approved") => ({
  ingredient_id,
  dimension,
  reason,
  status,
});

describe("loadClosedGapReasons (ADR 0178, #1057)", () => {
  beforeEach(() => {
    rows = [
      mark("ing-mvt-havsalt", "environment", "negligible"),
      mark("ing-mvt-vann", "environment", "not_relevant"),
      mark("ing-mvt-vann", "price", "not_relevant"),
      mark("ing-mvt-timian", "environment", "negligible", "awaiting_review"),
    ];
  });

  it("gir grunnen for hvert godkjente område, bare for denne ingrediensen", async () => {
    expect(await loadClosedGapReasons("ing-mvt-vann")).toEqual({
      environment: "not_relevant",
      price: "not_relevant",
    });
    expect(await loadClosedGapReasons("ing-mvt-havsalt")).toEqual({ environment: "negligible" });
  });

  it("en merking som venter på kontroll, teller ikke", async () => {
    expect(await loadClosedGapReasons("ing-mvt-timian")).toEqual({});
  });

  it("en lesefeil gir ingen avklarte hull", async () => {
    rows = "feil";
    expect(await loadClosedGapReasons("ing-mvt-vann")).toEqual({});
    expect(await loadClosedGapKeys()).toEqual(new Set());
  });
});
