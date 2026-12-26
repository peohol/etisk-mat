import { describe, expect, it } from "vitest";
import { recipeViewBySlug } from "./recipe-data.fixtures";

/**
 * Pico de gallo måler hovedråvaren i volum («2 cups chopped tomato»), og ingen godkjent kilde har vekt
 * for hakket, fersk tomat. Den gamle vekten (360 g) var anslått av modellen (#695). Da skal retten mangle
 * kcal-grunnlag, ikke få et tall. De andre ml-linjene veies fortsatt med FAO-tetthet (ADR 0127).
 */
describe("web-skårvisning: Pico de gallo uten vekt for tomaten (#695)", () => {
  it("får ikke et kcal-grunnlag når hovedråvaren mangler kildebelagt vekt", () => {
    const view = recipeViewBySlug("pico-de-gallo");
    expect(view).toBeDefined();
    expect(view!.energyPerServingKcal).toBeNull();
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
    const view = recipeViewBySlug("lasagne");
    expect(view).toBeDefined();
    expect(view!.energyPerServingKcal).not.toBeNull();
    expect(view!.energyPerServingKcal!).toBeGreaterThan(0);
  });
});
