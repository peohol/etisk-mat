import { describe, expect, it } from "vitest";
import {
  ALLERGEN_DESCRIPTIONS_NB,
  ALLERGEN_LABELS_NB,
  ALLERGEN_ORDER,
  detectAllergens,
  detectAllergensKeepingImported,
  mergeAllergens,
} from "./allergen";
import type { Allergen } from "./allergen";
import type { IngredientCategory } from "./ingredient";

describe("Allergen-registeret", () => {
  it("har de 14 merkepliktige allergenene", () => {
    expect(ALLERGEN_ORDER).toHaveLength(14);
  });

  it("har etikett og beskrivelse for hvert allergen", () => {
    for (const allergen of ALLERGEN_ORDER) {
      expect(ALLERGEN_LABELS_NB[allergen]).toBeTruthy();
      expect(ALLERGEN_DESCRIPTIONS_NB[allergen]).toBeTruthy();
    }
  });
});

describe("detectAllergens – treff via navn", () => {
  const cases: [string, Allergen][] = [
    ["Hvetemel", "gluten"],
    ["Havregryn", "gluten"],
    ["Sammalt rug", "gluten"],
    ["Reker", "skalldyr"],
    ["Torsk", "fisk"],
    ["Røkelaks", "fisk"],
    ["Peanøttsmør", "peanøtter"],
    ["Tofu", "soya"],
    ["Soyasaus", "soya"],
    ["Mandler", "nøtter"],
    ["Hasselnøtter", "nøtter"],
    ["Sellerirot", "selleri"],
    ["Dijonsennep", "sennep"],
    ["Sesamfrø", "sesam"],
    ["Tahini", "sesam"],
    ["Blåskjell", "bløtdyr"],
    ["Kjernemelk", "melk"],
  ];
  it.each(cases)("%s → %s", (name, allergen) => {
    expect(detectAllergens({ canonicalName: name })).toContain(allergen);
  });
});

describe("fiskeslag", () => {
  // Sjekkliste: første navneledd i Matvaretabellens grupper for fisk (4.1.1 og 4.1.2), avlest 28.12.2026.
  it.each(
    `Alaska pollock, Blåkveite, Blålange, Breiflabb, Brisling, Brosme, Gjedde, Havål, Horngjel, Hvitting,
    Hyse, Håbrann, Klippfisk, Kveite, Laks, Lange, Lomre, Lutefisk, Lyr, Makrell, Pangasius, Pigghå,
    Piggvar, Rødspette, Røye, Sei, Seibiff, Sik, Sild, Sjøtunge, Skate, Spekesild, Steinbit, Torsk,
    Tunfisk, Tørrfisk, Uer, Ål, Åbor, Ørret, Lysing, Tilapia`.split(/,\s+/),
  )("%s er fisk", (canonicalName) => {
    expect(detectAllergens({ canonicalName })).toEqual(["fisk"]);
  });

  it.each(["Kål", "Druer", "Musikk", "Slangeagurk"])("%s er ikke fisk", (canonicalName) => {
    expect(detectAllergens({ canonicalName })).not.toContain("fisk");
  });
});

describe("detectAllergens – treff via kategori", () => {
  it("meieri impliserer melk (også uten tydelig navn)", () => {
    expect(detectAllergens({ canonicalName: "Parmesan", category: "meieri" })).toContain("melk");
    expect(detectAllergens({ canonicalName: "Gulost", category: "meieri" })).toContain("melk");
  });

  it("egg-kategori impliserer egg", () => {
    expect(detectAllergens({ canonicalName: "Egg", category: "egg" })).toContain("egg");
  });

  it("kornkategorien impliserer gluten for hvetebaserte varer uten korn-ord i navnet", () => {
    expect(detectAllergens({ canonicalName: "Loff", category: "korn" })).toContain("gluten");
    expect(detectAllergens({ canonicalName: "Lasagneplater", category: "korn" })).toContain(
      "gluten",
    );
  });
});

describe("detectAllergens – unngår kjente falske treff", () => {
  it("kokosmelk er ikke melk", () => {
    expect(detectAllergens({ canonicalName: "Kokosmelk" })).not.toContain("melk");
  });

  it("eplemost er ikke melk (ost-delstreng)", () => {
    expect(detectAllergens({ canonicalName: "Eplemost" })).not.toContain("melk");
  });

  it("havredrikk er ikke melk (men havre gir gluten)", () => {
    const result = detectAllergens({ canonicalName: "Havredrikk" });
    expect(result).not.toContain("melk");
    expect(result).toContain("gluten");
  });

  it("mandelpotet er ikke nøtter", () => {
    expect(detectAllergens({ canonicalName: "Mandelpotet", category: "grønnsak" })).not.toContain(
      "nøtter",
    );
  });

  it("seitan er ikke fisk (sei-delstreng)", () => {
    expect(detectAllergens({ canonicalName: "Seitan" })).not.toContain("fisk");
  });

  it("rene grønnsaker gir ingen allergener", () => {
    expect(detectAllergens({ canonicalName: "Gulrot", category: "grønnsak" })).toEqual([]);
    expect(detectAllergens({ canonicalName: "Tomat", category: "grønnsak" })).toEqual([]);
  });

  it("naturlig glutenfrie korn flagges ikke som gluten (tross kornkategori)", () => {
    expect(detectAllergens({ canonicalName: "Ris", category: "korn" })).not.toContain("gluten");
    expect(detectAllergens({ canonicalName: "Rismel", category: "korn" })).not.toContain("gluten");
    // «Bokhvete» har «hvete» i navnet, men er glutenfri.
    expect(detectAllergens({ canonicalName: "Bokhvete", category: "korn" })).not.toContain(
      "gluten",
    );
    expect(detectAllergens({ canonicalName: "Maismel", category: "korn" })).not.toContain("gluten");
  });
});

describe("gluten i ris og malt krydder (#1120)", () => {
  const hasGluten = (canonicalName: string, category: IngredientCategory, aliases?: string[]) =>
    detectAllergens({ canonicalName, category, ...(aliases && { aliases }) }).includes("gluten");

  it.each([
    "Naturris",
    "Naturris, kokt",
    "Ris, upolert, naturris, langkornet, tørr",
    "Villris",
    "Jasminris",
    "Basmatiris",
    "Sushiris",
    "Grøtris",
  ])("%s er uten", (name) => {
    expect(hasGluten(name, "korn")).toBe(false);
  });

  it.each([
    "Ingefær, malt",
    "Kanel, malt",
    "Spisskummen, malt",
    "Gurkemeie, malt",
    "Malt svart pepper",
    "Nymalt pepper",
  ])("%s er uten, for malt betyr kvernet", (name) => {
    expect(hasGluten(name, "krydder_urter")).toBe(false);
  });

  it.each([
    "Malt",
    "Byggmalt",
    "Maltekstrakt",
    "Malt ekstrakt",
    "Malteddik",
    "Malt, tørket",
    "Krydderblanding med malt",
    "Malt, salt, pepper",
    "Pepper med maltekstrakt",
    "Kanel og malt",
  ])("%s har gluten også blant krydderne", (name) => {
    expect(hasGluten(name, "krydder_urter")).toBe(true);
  });

  it.each([
    "Byggris",
    "Havreris",
    "Speltris",
    "Puffris",
    "Kornblanding med naturris",
    "Pasta og villris",
    "Naturris med bulgur",
  ])("%s har fortsatt gluten", (name) => {
    expect(hasGluten(name, "korn")).toBe(true);
  });

  it("et synonym kan fortsatt gi gluten", () => {
    expect(hasGluten("Naturris", "korn", ["byggris"])).toBe(true);
    expect(hasGluten("Ingefær, malt", "krydder_urter", ["malt ingefær"])).toBe(false);
  });
});

describe("detectAllergens – synonymer og eksplisitt fasit", () => {
  it("bruker synonymer i tillegg til kanonisk navn", () => {
    expect(
      detectAllergens({ canonicalName: "Pasta", aliases: ["spaghetti av durumhvete"] }),
    ).toContain("gluten");
  });

  it("eksplisitt allergens-felt overstyrer deteksjonen", () => {
    // «Havregryn» ville normalt gi gluten, men her er den manuelt vurdert som glutenfri havre.
    expect(detectAllergens({ canonicalName: "Havregryn", allergens: [] })).toEqual([]);
    expect(detectAllergens({ canonicalName: "Vann", allergens: ["melk"] })).toEqual(["melk"]);
  });

  it("returnerer allergener i kanonisk rekkefølge", () => {
    const result = detectAllergens({
      canonicalName: "Lasagne med hvete, egg og melk",
      category: "meieri",
    });
    // gluten (#1) < egg (#3) < melk (#7) i ALLERGEN_ORDER.
    expect(result).toEqual(["gluten", "egg", "melk"]);
  });
});

describe("mergeAllergens", () => {
  it("slår sammen, fjerner duplikater og sorterer kanonisk", () => {
    expect(mergeAllergens([["melk"], ["gluten", "melk"], ["egg"]])).toEqual([
      "gluten",
      "egg",
      "melk",
    ]);
  });

  it("tom inndata gir tom liste", () => {
    expect(mergeAllergens([])).toEqual([]);
  });
});

describe("ord som ligner et allergen, og varer uten allergenordet i navnet (#714)", () => {
  // Fasit etter matinformasjonsforordningen, skrevet for hånd.
  it.each([
    ["Kikertpålegg", []],
    ["Frokostjuice", []],
    ["Østerssopp", []],
    ["Peanøttsmør", ["peanøtter"]],
    ["Worcestersaus", ["fisk"]],
    ["Aioli", ["egg"]],
    ["Crème fraîche", ["melk"]],
    ["Peanøttsmør med smør", ["peanøtter", "melk"]],
    ["Pålegg med egg", ["egg"]],
  ] as const)("%s → %j", (canonicalName, expected) => {
    expect(detectAllergens({ canonicalName })).toEqual(expected);
  });

  it("plantepostei er ikke melk, men leverpostei og baconpostei kan ha det og beholder melk", () => {
    expect(detectAllergens({ canonicalName: "Grønnsakspostei" })).toEqual([]);
    expect(detectAllergens({ canonicalName: "Leverpostei" })).toContain("melk");
    expect(detectAllergens({ canonicalName: "Baconpostei" })).toContain("melk");
  });

  it.each([
    ["Nøtter", ["nøtter"]],
    ["Nøtteblanding", ["nøtter"]],
    ["Macadamianøtter", ["nøtter"]],
    ["Peanøtter", ["peanøtter"]],
    ["Kokosnøtt", []],
    ["Muskatnøtt", []],
    ["Butternøttgresskar", []],
    ["Rognebær", []],
  ] as const)("%s → %j (ord med nøtt eller rogn i seg)", (canonicalName, expected) => {
    expect(detectAllergens({ canonicalName })).toEqual(expected);
  });

  it("Kviteseidsmør er melk, ikke fisk", () => {
    expect(detectAllergens({ canonicalName: "Kviteseidsmør" })).toEqual(["melk"]);
  });

  it("speilegg er fortsatt egg", () => {
    expect(detectAllergens({ canonicalName: "Speilegg" })).toEqual(["egg"]);
  });
});

describe("detectAllergensKeepingImported", () => {
  it("en kringle flyttet fra korn til tørrvarer har fortsatt gluten", () => {
    const shown = { canonicalName: "Kringle", category: "tørrvarer_bakevarer" } as const;
    expect(detectAllergens(shown)).toEqual([]);
    expect(
      detectAllergensKeepingImported(shown, { canonicalName: "Kringle", category: "korn" }),
    ).toEqual(["gluten"]);
  });

  it("et nytt navn skjuler ikke allergenet i det importerte navnet, og nye allergener kommer til", () => {
    const imported = { canonicalName: "Peanøttsmør", category: "annet" } as const;
    expect(
      detectAllergensKeepingImported({ canonicalName: "Pålegg", category: "annet" }, imported),
    ).toContain("peanøtter");
    expect(detectAllergensKeepingImported({ canonicalName: "Sesampålegg" }, imported)).toContain(
      "sesam",
    );
  });
});
