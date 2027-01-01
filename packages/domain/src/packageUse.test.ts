import { describe, expect, it } from "vitest";
import { usePackages } from "./packageUse";

/* Regnet for hånd. Mengdene og prisene er i docs/product/pakninger-spiselig-andel-og-svinn.md. */
describe("usePackages", () => {
  const at = (...uses: [day: number, amount: number][]) =>
    uses.map(([day, amount]) => ({ day, amount }));

  it("deler en pakke mellom retter, og kjøper bare hele pakker (regneeksempel 3 og 6)", () => {
    expect(usePackages(at([0, 200]), { perPackage: 125 })).toMatchObject({ buy: 250, left: 50 });
    expect(usePackages(at([0, 300]), { perPackage: 500 })).toMatchObject({ buy: 500, left: 200 });
    expect(usePackages(at([0, 0.5], [2, 0.5]), { perPackage: 1 })).toEqual({
      need: 1,
      buy: 1,
      left: 0,
      open: null,
      expired: [],
    });
  });

  it("gir samme gram bare til én rett (regneeksempel 10)", () => {
    expect(usePackages(at([0, 75], [1, 50]), { perPackage: 25, atHome: 100 })).toMatchObject({
      need: 125,
      buy: 25,
      left: 0,
    });
  });

  it("åpner en ny pakke når resten ikke holder til neste rett", () => {
    const uses = at([0, 0.5], [4, 0.5]);
    expect(usePackages(uses, { perPackage: 1, keepsDays: 4 })).toMatchObject({ buy: 1, left: 0 });
    expect(usePackages(uses, { perPackage: 1, keepsDays: 3 })).toEqual({
      need: 1,
      buy: 2,
      left: 1,
      open: { amount: 0.5, since: 4, until: 7 },
      expired: [{ amount: 0.5, since: 0, until: 3 }],
    });
  });

  it("regner holdbarheten på det som alt er åpnet, fra dagen det ble åpnet", () => {
    const stock = { perPackage: 1, keepsDays: 3, atHome: 0.5, atHomeSince: -2 };
    expect(usePackages(at([1, 0.5]), stock)).toMatchObject({ buy: 0, left: 0 });
    expect(usePackages(at([2, 0.5]), stock)).toMatchObject({ buy: 1, left: 1 });
  });

  it("åpner ikke en pakke til for en mengde ingen merker", () => {
    expect(usePackages(at([0, 1.04]), { perPackage: 1, shortfall: 0.05 })).toMatchObject({
      buy: 1,
      left: 0,
      open: null,
    });
    expect(usePackages(at([0, 1.06]), { perPackage: 1, shortfall: 0.05 })).toMatchObject({
      buy: 2,
    });
  });

  it("lar det som mangler, gjelde samlet for rettene som deler pakken, men ikke når den er gått ut", () => {
    // 100 + 320 g av bokser à 400 g: 20 g mangler, og 5 % av 420 g er 21 g.
    const beans = at([0, 100], [9, 320]);
    const box = { perPackage: 400, shortfall: 0.05 };
    expect(usePackages(beans, { ...box, keepsDays: 9 })).toMatchObject({ buy: 400, left: 0 });
    expect(usePackages(beans, { ...box, keepsDays: 2 })).toMatchObject({ buy: 800, left: 380 });
    // 10 g til er for mye: 430 g. 800 - 430 = 370 g igjen.
    const more = at([0, 100], [5, 320], [9, 10]);
    expect(usePackages(more, { ...box, keepsDays: 9 })).toMatchObject({ buy: 800, left: 370 });
  });

  it("tåler at retter kommer i vilkårlig rekkefølge, og at ingenting brukes", () => {
    expect(usePackages(at([4, 0.5], [0, 0.5]), { perPackage: 1, keepsDays: 3 }).buy).toBe(2);
    expect(usePackages([], { perPackage: 1, atHome: 0.5 })).toMatchObject({ buy: 0, left: 0.5 });
  });
});
