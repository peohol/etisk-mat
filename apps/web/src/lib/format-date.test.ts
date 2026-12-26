import { describe, expect, it } from "vitest";
import { earliestIsoDate, fmtDate, fmtSsbMonth } from "./format-date";

describe("datoer til visning", () => {
  it("skriver dato og SSB-måned på norsk", () => {
    expect(fmtDate("2026-08-19T07:01:03+00:00")).toBe("19.08.2026");
    expect(fmtDate("ugyldig")).toBe("");
    expect(fmtSsbMonth("2026M11")).toBe("november 2026");
  });

  it("finner den eldste datoen når en av dem kan mangle", () => {
    expect(earliestIsoDate(undefined, undefined)).toBeUndefined();
    expect(earliestIsoDate("2026-08-19", undefined)).toBe("2026-08-19");
    expect(earliestIsoDate("2026-08-19", "2025-01-01")).toBe("2025-01-01");
  });
});
