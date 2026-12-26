import { describe, expect, it } from "vitest";
import { WelfareSourceAnimal } from "./welfareSource";
import { welfareAnimalRejection } from "./welfareSourceRules";

describe("welfareAnimalRejection (#760)", () => {
  const rejected = (category: Parameters<typeof welfareAnimalRejection>[0]) =>
    WelfareSourceAnimal.options.filter(
      (animal) => welfareAnimalRejection(category, animal) !== null,
    );

  it("kjøtt kan ikke få melkeku, og bare kjøtt kan få storfe", () => {
    expect(rejected("kjøtt")).toEqual(["melkeku"]);
    expect(rejected("meieri")).toEqual(["storfe"]);
    expect(rejected("fett_olje")).toEqual(["storfe"]);
  });

  it("avviser ingenting når kategorien er ukjent", () => {
    expect(rejected(undefined)).toEqual([]);
  });
});
