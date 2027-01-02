import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import {
  STUDY_DIR,
  readAgribalyseRows,
  readBasis,
  readPooreNemecekSpread,
  readReferenceDishes,
} from "./files";
import { againstWorldDiet, burdensOf } from "./model";
import { productOf, referencesOf } from "./references";
import { studyReport } from "./report";
import { changeEffects, createStudy, ranksOf, type Change, type Study } from "./simulate";
import { WORLD_DIET } from "./world-diet";

describe("revisjonen av miljøskåringen", () => {
  const basis = readBasis();
  const spread = readPooreNemecekSpread();
  const dish = (id: string) => basis.dishes.find((candidate) => candidate.id === id)!;
  let study: Study;
  beforeAll(() => {
    study = createStudy(basis, readReferenceDishes(), referencesOf(basis, spread));
  });

  it("gir appens egen miljøskår for alle rettene og måltidene", () => {
    const { score } = study.method("A");
    for (const food of [...basis.dishes, ...basis.meals])
      expect(score(food).value, food.title).toBeCloseTo(food.app!.environment!.value, 3);
  });

  it("gir klimatallene regnet for hånd i rød linsesuppe", () => {
    // 27 g olivenolje × 5,42 + 160 g løk × 0,50 + 160 g gulrot × 0,43 + 6 g hvitløk × 0,50 + 225 g linser × 1,79.
    const soup = dish("recipe-rod-linsesuppe");
    expect(burdensOf(soup, basis.ingredients).kg_co2e).toBeCloseTo(0.701, 3);
    // 0,701 kg på 578 g uten vann er 1,213 per kg. 100 − 20 · log2(2,213) = 77,1.
    expect(study.method("A").score(soup).subscores.climate).toBeCloseTo(77.1, 1);
    // Ny omregning: 100 / (1 + 1,213 / 3,495) = 74,2.
    expect(study.method("A", "T2").score(soup).subscores.climate).toBeCloseTo(74.2, 1);
  });

  it("gir Kunnskaps håndregning av klima i osteomeletten med forslaget", () => {
    // 5,10 kg CO₂e. Mengden er ½ · 842/2260 + ½ · 304,6/1402 = 0,295. Forholdstallet er 5,10 / (4,9 · 0,295) = 3,53.
    const omelette = againstWorldDiet(dish("recipe-osteomelett"), basis.ingredients);
    expect(omelette.subscores.climate).toBeCloseTo(22.1, 1);
  });

  it("bruker referansene Kunnskap har kontrollert", () => {
    const { proposedScale } = JSON.parse(readFileSync(`${STUDY_DIR}kunnskap.json`, "utf8")) as {
      proposedScale: { foodAmount: string; referencePerFoodAmount: Record<string, number> };
    };
    expect(WORLD_DIET.burden).toEqual(proposedScale.referencePerFoodAmount);
    expect(proposedScale.foodAmount).toBe(
      `0.5 * kcal / ${WORLD_DIET.kcal} + 0.5 * grams / ${WORLD_DIET.grams}`,
    );
  });

  it.each<Change>(["vann", "fordamping", "dobbel", "porsjoner"])(
    "endrer ikke dagens skår eller forslaget ved «%s»",
    (change) => {
      for (const method of [study.method("A"), study.proposal()])
        for (const { points } of changeEffects(study, change, method))
          expect(points).toBeCloseTo(0, 6);
    },
  );

  it("lar like verdier dele plass", () => {
    expect(ranksOf([5, 9, 5, 1])).toEqual([2.5, 1, 2.5, 4]);
  });

  it("finner varegruppen, og ingen gruppe når tallene er fra en annen kilde", () => {
    expect(productOf(basis.ingredients["ing-mvt-gulost"]!.perKg, spread)).toBe("Cheese");
    expect(productOf(basis.ingredients["ing-mvt-smor"]!.perKg, spread)).toBeUndefined();
  });

  it("har en rapport som er lik den skriptet lager (pnpm miljo:utred simuler)", () => {
    const report = studyReport(basis, readReferenceDishes(), spread, readAgribalyseRows());
    expect(readFileSync(`${STUDY_DIR}simulering.md`, "utf8")).toBe(report);
  });
});
