import { describe, expect, it } from "vitest";
import type { IngredientCategory } from "./ingredient";
import { WelfareSourceAnimal } from "./welfareSource";
import { welfareAnimalRejection, welfareRubricMissingReason } from "./welfareSourceRules";

// Fasit skrevet for hånd ut fra hvilket dyr varen kommer fra.
describe("welfareRubricMissingReason (#760)", () => {
  const reason = (canonicalName: string, category: IngredientCategory = "kjøtt") =>
    welfareRubricMissingReason({ canonicalName, category });

  it.each([
    "Oksekjøtt",
    "Storfekjøtt, høyrygg",
    "Biff",
    "Flatbiff",
    "Kalvekjøtt",
    "Lever, kalv",
    "Entrecôte",
    "Kjøttdeig",
    "Karbonadedeig",
    "Kjøttdeig av svin og storfe",
  ])("%s er storfe og venter på egen vurdering", (name) => {
    expect(reason(name)).toMatch(/ingen egen vurdering/);
  });

  it.each([
    "Svinekjøtt",
    "Svinebiff",
    "Kjøttdeig av svin",
    "Kyllingkjøttdeig",
    "Biff av lam",
    "Reinsdyrbiff",
    "Elgkalv",
    "Bacon",
    "Char siu (kinesisk bbq-svin)",
    "Andebryst",
  ])("%s er ikke storfe", (name) => {
    expect(reason(name)).toBeNull();
  });

  it("gjelder bare kjøtt", () => {
    expect(reason("Bifftomat", "grønnsak")).toBeNull();
    expect(reason("Kalvemelk", "meieri")).toBeNull();
  });
});

describe("welfareAnimalRejection (#760)", () => {
  it("avviser bare melkeku for kjøtt", () => {
    const rejected = WelfareSourceAnimal.options.filter(
      (animal) => welfareAnimalRejection("kjøtt", animal) !== null,
    );
    expect(rejected).toEqual(["melkeku"]);
    expect(welfareAnimalRejection("meieri", "melkeku")).toBeNull();
    expect(welfareAnimalRejection(undefined, "melkeku")).toBeNull();
  });
});
