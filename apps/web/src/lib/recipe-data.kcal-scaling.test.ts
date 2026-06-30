import { describe, expect, it } from "vitest";
import { recipeViewBySlug } from "./recipe-data.fixtures";

/**
 * Regresjonsvakt for at Pico de gallo får kcal-skalering (ADR 0127). Retten ble tidligere blokkert
 * fordi jalapeño (ml-målt) og limesaft manglet tetthet – Matvaretabellen har ingen volum-/tetthetsdata
 * for dem. Med FAO-tetthet (jalapeño → «Chili, red» 0,5 g/ml; limesaft → sitrusjuice 1,038 g/ml) løses
 * ml-linjene til gram, masse-/energidekningen kommer over terskelen, og kcal-skalering tilbys.
 */
describe("web-skårvisning: kcal-skalering for Pico de gallo (ADR 0127)", () => {
  it("Pico de gallo får et kcal-grunnlag (ikke lenger blokkert av manglende tetthet)", () => {
    const view = recipeViewBySlug("pico-de-gallo");
    expect(view).toBeDefined();
    expect(view!.energyPerServingKcal).not.toBeNull();
    expect(view!.energyPerServingKcal!).toBeGreaterThan(0);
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
