import { describe, expect, it } from "vitest";
import { priceAge } from "./priceAge";

const NOW = new Date("2026-12-26T12:00:00Z");
const age = (sourcePriceDate: string | null | undefined, retrievedAt = "2026-12-26T08:00:00Z") =>
  priceAge({ sourcePriceDate, retrievedAt }, NOW);

describe("alderen på en butikkpris", () => {
  it("er fersk til og med 90 døgn", () => {
    // 90 døgn før 26.12.2026 kl. 12 er 27.9.2026 kl. 12.
    expect(age("2026-12-26T08:00:00Z")).toBe("fresh");
    expect(age("2026-09-27T12:00:00Z")).toBe("fresh");
    expect(age("2026-09-27T11:59:00Z")).toBe("old");
  });

  it("er for gammel når den er over tre år", () => {
    expect(age("2023-12-26T12:00:00Z")).toBe("old");
    expect(age("2023-12-26T11:59:00Z")).toBe("expired");
    // Basilikum: prisen er hentet i dag, men gjaldt i august 2023.
    expect(age("2023-08-03T05:00:43+00:00")).toBe("expired");
  });

  it("er ukjent uten gyldig prisdato, og for gammel når den er hentet for over tre år siden", () => {
    for (const missing of [undefined, null, "", "ukjent"]) expect(age(missing)).toBe("unknown_date");
    expect(age(undefined, "2023-12-01T00:00:00Z")).toBe("expired");
  });
});
