import { describe, expect, it } from "vitest";
import { WelfareSourceAnimal } from "./welfareSource";
import { welfareAnimalRejection, type WelfareAnimalSubject } from "./welfareSourceRules";

const rejected = (subject: WelfareAnimalSubject) =>
  WelfareSourceAnimal.options.filter((animal) => welfareAnimalRejection(subject, animal) !== null);

describe("welfareAnimalRejection", () => {
  it("kjøtt kan ikke få melkeku, og bare kjøtt kan få storfe (#760)", () => {
    expect(rejected({ category: "kjøtt" })).toEqual(["melkeku", "oppdrettslaks", "villfisk"]);
    expect(rejected({ category: "meieri" })).toEqual(["oppdrettslaks", "storfe", "villfisk"]);
    expect(rejected({ category: "fett_olje" })).toEqual(["oppdrettslaks", "storfe", "villfisk"]);
  });

  it("avviser ingenting når kategorien og navnet er ukjent", () => {
    expect(rejected({})).toEqual([]);
  });

  const fish = (canonicalName: string) =>
    rejected({ category: "fisk_skalldyr", canonicalName }).filter((animal) => animal !== "storfe");

  it.each(["Torsk", "Lysing", "Makrell", "Villaks", "Vill ørret", "Ansjosfilet"])(
    "%s er villfanget og kan ikke få oppdrettslaks (#1013)",
    (name) => expect(fish(name)).toEqual(["oppdrettslaks"]),
  );

  it.each(["Laks", "Røkt laks", "Regnbueørret", "Oppdrettslaks"])(
    "%s er oppdrettet og kan ikke få villfisk (#1013)",
    (name) => expect(fish(name)).toEqual(["villfisk"]),
  );

  it.each(["Reker", "Blåskjell", "Blekksprut", "Sjømat (blandet)", "Oppdrettstorsk", "Tilapia"])(
    "%s kan ikke få noen av fiskene (#1013)",
    (name) => expect(fish(name)).toEqual(["oppdrettslaks", "villfisk"]),
  );
});
