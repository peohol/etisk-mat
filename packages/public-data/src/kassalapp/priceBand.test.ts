import { describe, expect, it } from "vitest";
import { computePriceBand } from "./priceBand";

describe("computePriceBand", () => {
  it("gir et trimmet bånd og inkluderer hovedtallet", () => {
    // median 30; behold 0,5×–2× = [15, 60]; 200 og 5 trimmes bort.
    const band = computePriceBand([20, 25, 30, 35, 40, 200, 5], 28);
    expect(band).toBeDefined();
    expect(band).toMatchObject({ low: 20, high: 40 });
    expect(band?.sampleSize).toBe(5);
  });

  it("utvider båndet slik at hovedtallet alltid er med", () => {
    const band = computePriceBand([20, 22, 24], 30); // central over max
    expect(band?.high).toBe(30);
    const band2 = computePriceBand([20, 22, 24], 15); // central under min
    expect(band2?.low).toBe(15);
  });

  it("returnerer undefined når grunnlaget er for tynt", () => {
    expect(computePriceBand([], 10)).toBeUndefined();
    expect(computePriceBand([25], 25)).toBeUndefined();
  });

  it("ignorerer ugyldige verdier (0/negativ/NaN)", () => {
    expect(computePriceBand([0, -5, Number.NaN, 30], 30)).toBeUndefined();
  });
});
