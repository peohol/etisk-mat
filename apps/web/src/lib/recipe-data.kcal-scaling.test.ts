import { describe, expect, it } from "vitest";
import { lasagneView, recipeViewBySlug } from "./recipe-data.fixtures";

/**
 * Pico de gallo måler hovedråvaren i volum («2 cups chopped tomato»). Matvaretabellen og FAO har ingen vekt for hakket,
 * fersk tomat, så retten manglet kcal-grunnlag til USDA ble godkjent som reserve (#695, ADR 20261231-d6v7).
 */
describe("web-skårvisning: Pico de gallo med vekten av hakket tomat fra USDA", () => {
  it("får et kcal-grunnlag når hovedråvaren har kildebelagt vekt", () => {
    // Tomaten alene er 473 ml ÷ 236,588 ml × 180 g = 360 g, og 360 g × 12 kcal ÷ 100 = 43 kcal. De andre linjene
    // gir 35 kcal, så retten har 78 kcal delt på 6 porsjoner.
    expect(recipeViewBySlug("pico-de-gallo")!.energyPerServingKcal).toBe(13);
  });
});

/**
 * Regresjonsvakt for at Lasagne får kcal-skalering (ADR 0128). Retten ble blokkert av to ekte
 * datahull: vann (200 ml) manglet både tetthet OG 0-kcal-næring (dro energidekningen under terskelen),
 * og miso (4 ss) manglet tetthet. Vann hentes nå fra Matvaretabellen («Vann, drikkevann» → ing-mvt-vann,
 * 0 kcal + 1,0 g/ml), og miso-linjen er skrevet om til et veid grammål.
 */
describe("web-skårvisning: kcal-skalering for Lasagne (ADR 0128)", () => {
  it("Lasagne får et kcal-grunnlag (vann fra Matvaretabellen + miso i gram)", () => {
    const view = lasagneView;
    expect(view.energyPerServingKcal).not.toBeNull();
    expect(view.energyPerServingKcal!).toBeGreaterThan(0);
  });
});
