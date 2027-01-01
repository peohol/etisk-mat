import { describe, expect, it } from "vitest";
import { drainedFractionFor } from "./drainedFraction";
import {
  isLiquidPacked,
  parseCountFromName,
  parseDrainedWeight,
  parseWeightFromName,
  productPricePerKg,
  productToPricePerKg,
  resolveProductWeight,
  withSharedPackageSize,
  type PricedProductInput,
} from "./price";

describe("productToPricePerKg", () => {
  it("vektvarer: regner direkte til kr/kg (g, kg, hg)", () => {
    expect(
      productToPricePerKg({ currentPrice: 24.9, weight: 1000, weightUnit: "g" }),
    ).toMatchObject({
      ok: true,
      nokPerKg: 24.9,
      basis: "weight",
    });
    expect(productToPricePerKg({ currentPrice: 50, weight: 2, weightUnit: "kg" })).toMatchObject({
      ok: true,
      nokPerKg: 25,
    });
    // 5 hg = 0,5 kg → 60 kr/kg.
    expect(productToPricePerKg({ currentPrice: 30, weight: 5, weightUnit: "hg" })).toMatchObject({
      ok: true,
      nokPerKg: 60,
    });
  });

  it("volumvarer: bruker tetthet (kg/l) for ml/dl/l", () => {
    const r = productToPricePerKg(
      { currentPrice: 24.9, weight: 1, weightUnit: "l" },
      { densityGramPerMl: 1.03 },
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.basis).toBe("volume");
      expect(r.nokPerKg).toBeCloseTo(24.9 / 1.03, 5);
      expect(r.packageKg).toBeCloseTo(1.03, 5);
    }
  });

  it("volumvarer uten tetthet → missing_density (gjetter ikke)", () => {
    expect(productToPricePerKg({ currentPrice: 24.9, weight: 1, weightUnit: "l" })).toEqual({
      ok: false,
      reason: "missing_density",
    });
  });

  it("stykkvarer: bruker gram-per-stykk (6 egg × 60 g = 0,36 kg → 100 kr/kg)", () => {
    const r = productToPricePerKg(
      { currentPrice: 36, weight: 6, weightUnit: "stk" },
      { gramPerPiece: 60 },
    );
    expect(r).toMatchObject({ ok: true, nokPerKg: 100, basis: "piece" });
  });

  it("godtar Kassalapps engelske enhet «piece» (ikke bare norske aliaser)", () => {
    // Avocado 2pk: weight_unit "piece", 2 stk × 150 g = 0,3 kg → 30/0,3 = 100 kr/kg.
    const r = productToPricePerKg(
      { currentPrice: 30, weight: 2, weightUnit: "piece" },
      { gramPerPiece: 150 },
    );
    expect(r).toMatchObject({ ok: true, nokPerKg: 100, basis: "piece" });
  });

  it("stykkvarer uten gram-per-stykk → missing_gram_per_piece", () => {
    expect(productToPricePerKg({ currentPrice: 36, weight: 6, weightUnit: "stk" })).toEqual({
      ok: false,
      reason: "missing_gram_per_piece",
    });
  });

  it("avviser manglende/uplausibel pris, manglende vekt og ukjent enhet", () => {
    expect(productToPricePerKg({ currentPrice: 0, weight: 1, weightUnit: "kg" })).toEqual({
      ok: false,
      reason: "missing_price",
    });
    expect(productToPricePerKg({ currentPrice: null, weight: 1, weightUnit: "kg" })).toEqual({
      ok: false,
      reason: "missing_price",
    });
    expect(productToPricePerKg({ currentPrice: 10, weight: 0, weightUnit: "kg" })).toEqual({
      ok: false,
      reason: "missing_weight",
    });
    expect(productToPricePerKg({ currentPrice: 10, weight: 1, weightUnit: "boks" })).toEqual({
      ok: false,
      reason: "unknown_unit",
    });
  });
});

describe("parseWeightFromName", () => {
  it("tolker enkle størrelses-token i navnet (bekreftet ved live henting)", () => {
    // Reelle navn der Kassalapp har weight/weight_unit = null og størrelsen kun står i navnet.
    expect(parseWeightFromName("Änglamark Hvetemel 1kg")).toEqual({ weight: 1, unit: "kg" });
    expect(parseWeightFromName("Regal Bakerens Utvalgte Hvetemel 2000g")).toEqual({
      weight: 2000,
      unit: "g",
    });
    expect(parseWeightFromName("Hvetemel Siktet 2kg Møllerens")).toEqual({ weight: 2, unit: "kg" });
    expect(parseWeightFromName("Tine Lettmelk 0,5% fett 1l")).toEqual({ weight: 1, unit: "l" });
  });

  it("tolker flerpakning «N x M enhet» som totalvekt", () => {
    expect(parseWeightFromName("Regal Siktet Hvetemel 4stk x 2kg, 8kg")).toEqual({
      weight: 8,
      unit: "kg",
    });
    expect(parseWeightFromName("Mutti Knuste Tomater 2x210g")).toEqual({ weight: 420, unit: "g" });
  });

  it("gjetter ikke på brøk-/uklare størrelser (returnerer undefined)", () => {
    // «1/2kg» skal IKKE bli «2 kg»; uten utvetydig token gir vi opp i stedet for å gjette feil.
    expect(parseWeightFromName("Tine Meierismør 1/2kg")).toBeUndefined();
    expect(parseWeightFromName("Basilikum 12cm Stor Potte")).toBeUndefined();
    expect(parseWeightFromName("Gulrot pr stk")).toBeUndefined();
    expect(parseWeightFromName(null)).toBeUndefined();
    expect(parseWeightFromName("")).toBeUndefined();
  });
});

describe("resolveProductWeight", () => {
  it("foretrekker de strukturerte feltene når de finnes", () => {
    expect(resolveProductWeight({ weight: 2, weightUnit: "kg", name: "Hvetemel 1kg" })).toEqual({
      weight: 2,
      unit: "kg",
      source: "field",
    });
  });

  it("faller tilbake på navnet når feltene mangler (null/tom)", () => {
    expect(
      resolveProductWeight({ weight: null, weightUnit: null, name: "Änglamark Hvetemel 1kg" }),
    ).toEqual({
      weight: 1,
      unit: "kg",
      source: "name",
    });
  });

  it("returnerer undefined når verken felt eller navn gir en størrelse", () => {
    expect(
      resolveProductWeight({ weight: null, weightUnit: null, name: "Hvitløk" }),
    ).toBeUndefined();
  });
});

describe("productPricePerKg: varer i lake og bunter", () => {
  it("bruker avrent vekt fra navnet eller beskrivelsen", () => {
    expect(
      productPricePerKg({ name: "Oliven grønne 340g (avrent vekt 200 g)", currentPrice: 30 }),
    ).toMatchObject({ ok: true, nokPerKg: 150, package: { weight: 200, source: "drained" } });
    expect(
      productPricePerKg({
        name: "Kapers 100g",
        description: "Kapers i lake. Avrent vekt: 60 g.",
        weight: 100,
        weight_unit: "g",
        currentPrice: 18,
      }),
    ).toMatchObject({ ok: true, nokPerKg: 300, package: { weight: 60, source: "drained" } });
  });

  it("næringstekst «per 100 g avrent vare» i beskrivelsen gir ikke en falsk pakningsvekt", () => {
    expect(
      productPricePerKg({
        name: "Grønne oliven 340g",
        description: "Næringsinnhold per 100 g avrent vare: energi 600 kJ.",
        currentPrice: 30,
      }),
    ).toEqual({ ok: false, reason: "drained_weight_unknown" });
  });

  it("vare i lake uten oppgitt avrent vekt kan ikke regnes om", () => {
    expect(
      productPricePerKg({
        name: "Grønne oliven uten stein",
        weight: 340,
        weight_unit: "g",
        currentPrice: 30,
      }),
    ).toEqual({ ok: false, reason: "drained_weight_unknown" });
    expect(productPricePerKg({ name: "Mozzarella i vann 125g", currentPrice: 20 })).toEqual({
      ok: false,
      reason: "drained_weight_unknown",
    });
  });

  it("med regel prises oliven i lake med USDA-standardens minste avrente andel (ADR 0191)", () => {
    const ctx = { allowDrainedFraction: true };
    // Uten stein: USDA 170,1 / 430,9 av 340 g.
    const pitted = productPricePerKg(
      { name: "Grønne oliven uten stein", weight: 340, weight_unit: "g", currentPrice: 30 },
      ctx,
    );
    expect(pitted).toMatchObject({ ok: true, package: { source: "drained_estimated" } });
    if (pitted.ok) {
      expect(pitted.package.weight).toBeCloseTo((340 * 170.1) / 430.9);
      expect(pitted.nokPerKg).toBeCloseTo(30 / ((0.34 * 170.1) / 430.9));
    }
    // Hele oliven: USDA 219,7 / 430,9.
    const whole = productPricePerKg({ name: "Kalamata oliven 300g", currentPrice: 40 }, ctx);
    expect(whole).toMatchObject({ ok: true, package: { source: "drained_estimated" } });
    if (whole.ok) expect(whole.package.weight).toBeCloseTo((300 * 219.7) / 430.9);
    // Butikken har lagt inn den avrente vekten i feltet (Oda: 170 g), men navnet har etikettens vekt med
    // lake (340 g): andelen brukes på 340 g, ikke på 170 g en gang til.
    const oda = productPricePerKg(
      { name: "Grønne oliven Uten sten, 340 g", weight: 170, weight_unit: "g", currentPrice: 28.9 },
      ctx,
    );
    expect(oda).toMatchObject({ ok: true, package: { source: "drained_estimated" } });
    if (oda.ok) expect(oda.package.weight).toBeCloseTo((340 * 170.1) / 430.9);
    // Oppgitt avrent vekt går alltid foran andelen.
    expect(
      productPricePerKg({ name: "Oliven 340g (170 g avrent)", currentPrice: 30 }, ctx),
    ).toMatchObject({ package: { weight: 170, source: "drained" } });
  });

  it("andelen gjelder bare varer standarden dekker, og bare i vektenheter", () => {
    const ctx = { allowDrainedFraction: true };
    expect(productPricePerKg({ name: "Mozzarella i vann 125g", currentPrice: 20 }, ctx)).toEqual({
      ok: false,
      reason: "drained_weight_unknown",
    });
    expect(
      productPricePerKg(
        { name: "Oliven i lake", weight: 0.5, weight_unit: "l", currentPrice: 40 },
        ctx,
      ),
    ).toEqual({ ok: false, reason: "drained_weight_unknown" });
  });

  it("andel avrent vekt velges fra varenavnet", () => {
    expect(drainedFractionFor("OLIVEN GRØNN U/STEN 340G")?.fraction).toBeCloseTo(0.395, 3);
    expect(drainedFractionFor("Fylte oliven med paprika")?.fraction).toBeCloseTo(0.395, 3);
    expect(drainedFractionFor("Kalamata oliven 300g")?.fraction).toBeCloseTo(0.51, 2);
    expect(drainedFractionFor("Olivenolje extra virgin")).toBeUndefined();
    expect(drainedFractionFor("Kapers i lake")).toBeUndefined();
  });

  it("potteplanter regnes ikke om: vekten gjelder planten med jord og potte", () => {
    expect(
      productPricePerKg({
        name: "Basilikum 12cm Stor Potte",
        weight: 425,
        weight_unit: "g",
        currentPrice: 39.9,
      }),
    ).toMatchObject({ ok: false, reason: "potted_plant", package: { weight: 425, unit: "g" } });
    expect(
      productPricePerKg({
        name: "Dill 6,5cm Potte Gartner",
        weight: 200,
        weight_unit: "g",
        currentPrice: 23.9,
      }),
    ).toMatchObject({ ok: false, reason: "potted_plant" });
    // Skårne urter i pakke har nettovekt og regnes om som vanlig.
    expect(
      productPricePerKg({
        name: "Dill 40g pakke",
        weight: 40,
        weight_unit: "g",
        currentPrice: 39.9,
      }),
    ).toMatchObject({ ok: true, package: { weight: 40 } });
    // «Potte» som del av et lengre ord er ikke en potteplante.
    expect(
      productPricePerKg({ name: "Pottemos 500g", weight: 500, weight_unit: "g", currentPrice: 50 }),
    ).toMatchObject({ ok: true });
  });

  it("olivenolje og tilberedningstekst er ikke «i lake»", () => {
    expect(isLiquidPacked("Olivenolje 1l First Price")).toBe(false);
    expect(isLiquidPacked("Grønne oliven")).toBe(true);
    expect(isLiquidPacked("Sylteagurk i lake")).toBe(true);
    expect(
      productPricePerKg({
        name: "Basmatiris 1kg",
        description: "Kokes i vann i 12 minutter.",
        currentPrice: 40,
      }),
    ).toMatchObject({ ok: true, nokPerKg: 40, package: { source: "name" } });
  });

  it("tolker avrent vekt i vanlige skrivemåter", () => {
    expect(parseDrainedWeight("Avrent vekt: 150 g")).toEqual({ weight: 150, unit: "g" });
    expect(parseDrainedWeight("avrent ca. 1,2 kg")).toEqual({ weight: 1.2, unit: "kg" });
    expect(parseDrainedWeight("230g avrent", { allowTrailing: true })).toEqual({
      weight: 230,
      unit: "g",
    });
    expect(parseDrainedWeight("Drained weight 90 g")).toEqual({ weight: 90, unit: "g" });
    expect(parseDrainedWeight("Oliven 340g")).toBeUndefined();
    // Flerpakning gir totalvekten, ikke én boks.
    expect(parseDrainedWeight("Tunfisk 3 x 56g avrent", { allowTrailing: true })).toEqual({
      weight: 168,
      unit: "g",
    });
    expect(parseDrainedWeight("Avrent vekt: 3 x 56 g")).toEqual({ weight: 168, unit: "g" });
    // «150 g avrent» godtas i navnet, ikke i beskrivelsen.
    expect(parseDrainedWeight("230g avrent")).toBeUndefined();
    // Referansemengde i næringstekst er ikke pakningens vekt.
    expect(
      parseDrainedWeight("Energi per 100 g avrent vare", { allowTrailing: true }),
    ).toBeUndefined();
    expect(
      parseDrainedWeight("Næring pr. 100 g avrent vare", { allowTrailing: true }),
    ).toBeUndefined();
  });

  it("potteplanter uten ordet «potte» kjennes igjen på hylla, pottemålet og vekten (#641)", () => {
    const herb = (name: string, weight: number, shelf: { category?: string; url?: string }) =>
      productPricePerKg({
        name,
        weight,
        weight_unit: "g",
        currentPrice: 39.9,
        url: shelf.url,
        category: shelf.category ? [{ name: "Frukt & grønt" }, { name: shelf.category }] : null,
      });
    const herbs = { category: "Krydderurter" };
    const meny = "https://meny.no/Varer/frukt-gront/krydderurter/koriander/koriander-7027620023007";
    for (const potted of [
      herb("Koriander 12cm Stor", 425, herbs),
      herb("Koriander 12cm Stor", 425, { url: meny }),
      herb("Koriander 650g Ravnsborg", 650, herbs),
    ]) {
      expect(potted).toMatchObject({ ok: false, reason: "potted_plant" });
    }
    // 39,90 kr / 0,040 kg = 997,50 kr/kg.
    const cut = herb("Koriander 40g pakke", 40, herbs);
    expect(cut.ok && cut.nokPerKg).toBeCloseTo(997.5);
    // Et mål i centimeter betyr bare potte for urter.
    expect(herb("Kakebunn 28cm 550g", 550, { category: "Kaker" }).ok).toBe(true);
  });

  it("en bunt, potte eller pakke regnes aldri som ett stykk", () => {
    const ctx = { gramPerPiece: 5 };
    expect(
      productPricePerKg(
        { name: "Dill bunt", weight: 1, weight_unit: "stk", currentPrice: 25 },
        ctx,
      ),
    ).toMatchObject({ ok: false, reason: "bundle_not_piece" });
    expect(
      productPricePerKg(
        { name: "Basilikum i potte", weight: 1, weight_unit: "stk", currentPrice: 30 },
        ctx,
      ),
    ).toMatchObject({ ok: false, reason: "bundle_not_piece" });
    expect(productToPricePerKg({ currentPrice: 25, weight: 1, weightUnit: "bunt" }, ctx)).toEqual({
      ok: false,
      reason: "bundle_not_piece",
    });
    expect(productToPricePerKg({ currentPrice: 40, weight: 1, weightUnit: "pk" }, ctx)).toEqual({
      ok: false,
      reason: "bundle_not_piece",
    });
    // Kjent antall i et nett er fortsatt stykk.
    expect(
      productPricePerKg(
        { name: "Sitroner nett", weight: 4, weight_unit: "stk", currentPrice: 20 },
        { gramPerPiece: 100 },
      ),
    ).toMatchObject({ ok: true, nokPerKg: 50, basis: "piece" });
    // En bunt med oppgitt vekt i gram er en vanlig vektvare.
    expect(productPricePerKg({ name: "Dill bunt 20g", currentPrice: 25 }, ctx)).toMatchObject({
      ok: true,
      nokPerKg: 1250,
    });
  });
});

describe("feil i kildedataene (#642)", () => {
  // Navn, felt og priser er hentet fra Kassalapp 26.12.2026; fasiten er regnet for hånd.
  it("«1 stk» på en storpakning: navnets vekt gjelder, ikke ingrediensens vekt per stykk", () => {
    // 369 kr / 10 kg. Med 2 g per sukkerbit ble det 184 500 kr/kg.
    expect(
      productPricePerKg(
        { name: "Sukker 10kg 10x1kg", weight: 1, weight_unit: "piece", currentPrice: 369 },
        { gramPerPiece: 2 },
      ),
    ).toMatchObject({ ok: true, nokPerKg: 36.9, package: { weight: 10, source: "name" } });
    // Flere stykk i feltet er et ekte antall: 12 egg à 55 g = 0,66 kg.
    const eggs = productPricePerKg(
      { name: "Egg 12stk 63g", weight: 12, weight_unit: "piece", currentPrice: 33 },
      { gramPerPiece: 55 },
    );
    expect(eggs).toMatchObject({ ok: true, basis: "piece" });
    if (eggs.ok) expect(eggs.nokPerKg).toBeCloseTo(50);
  });

  it("pakningsvekt som strider klart mot navnet, brukes ikke", () => {
    expect(
      productPricePerKg({
        name: "Gourmetmais Crispy 3pk 450g Bonduelle",
        weight: 450000,
        weight_unit: "g",
        currentPrice: 66.9,
      }),
    ).toMatchObject({ ok: false, reason: "package_size_conflict" });
    expect(
      productPricePerKg({
        name: "Safran 0,5g Mill&Mortar",
        weight: 0.05,
        weight_unit: "g",
        currentPrice: 185,
      }),
    ).toMatchObject({ ok: false, reason: "package_size_conflict" });
  });

  it("felt som passer med navnet, godtas også for flerpakninger, avrent vekt og to størrelser", () => {
    const ok = (name: string, weight: number, weight_unit: string) =>
      productPricePerKg({ name, weight, weight_unit, currentPrice: 100 }, { densityGramPerMl: 1 })
        .ok;
    expect(ok("Sprite u/sukker 0,33l boks Brett A 20stk", 6600, "ml")).toBe(true);
    expect(ok("Laffy Taffy Banana 23 g (3 pakke)", 75, "g")).toBe(true);
    expect(ok("Mr Beast Bar 60 g x 3", 190, "g")).toBe(true);
    expect(ok("Kikerter 410 g", 0.25, "kg")).toBe(true);
    expect(ok("Southern Fried Kyllingfilet 30-50g, 5kg", 5000, "g")).toBe(true);
    // Næringsmengder i navnet er ikke pakningens størrelse.
    expect(ok("Proteinyoghurt 20g protein", 200, "g")).toBe(true);
    expect(ok("Yoghurt Protein 20g", 200, "g")).toBe(true);
    // Ulike slags størrelser kan ikke sammenlignes.
    expect(ok("Proteinshake 25g protein", 330, "ml")).toBe(true);
  });

  it("plassholderpris og kilopris nær null er ikke en pris", () => {
    expect(
      productPricePerKg({
        name: "Poteter Kokte pr Kg",
        weight: 1000,
        weight_unit: "g",
        currentPrice: 1000,
      }),
    ).toMatchObject({ ok: false, reason: "placeholder_price" });
    expect(
      productPricePerKg({
        name: "Superbrød Glutenfri",
        weight: 480,
        weight_unit: "kg",
        currentPrice: 68,
      }),
    ).toMatchObject({ ok: false, reason: "implausible_price" });
  });
});

describe("antall i varenavnet", () => {
  it("leser et entydig antall", () => {
    expect(parseCountFromName("Egg Frittgående 18stk S/M First Price")).toEqual({
      weight: 18,
      unit: "stk",
    });
    expect(parseCountFromName("Egg fra frittgående høner Str M, 18 stk")).toMatchObject({
      weight: 18,
    });
  });

  it("gjetter ikke når det er uklart hva som telles", () => {
    for (const name of [
      "Økologisk Mangoyoghurt (Kartong 6stk)",
      "Muffins 2pk 6stk",
      "Egg 12-pk 6stk",
      "Egg 6-pakning 6 stk",
      "Egg 6 stk x 2",
      "Egg L 10+2 stk",
      "Rundstykker 4x6stk",
      "Pølser 8-10 stk",
      "Vaniljestang 1stk",
      "Gulrot pr stk",
      "Avocado 2pk Spisemoden",
      null,
    ]) {
      expect(parseCountFromName(name)).toBeUndefined();
    }
  });

  it("vekt i navnet går foran antallet", () => {
    expect(resolveProductWeight({ name: "Gårdsegg Norske L 12stk 756g" })).toEqual({
      weight: 756,
      unit: "g",
      source: "name",
    });
  });
});

describe("pakningsstørrelse fra andre butikker (withSharedPackageSize)", () => {
  const butter: PricedProductInput[] = [
    { name: "Meierismør 500g Tine", weight: 500, weight_unit: "g", currentPrice: 69.9 },
    { name: "Ekte meierismør 500 g", weight: 0.5, weight_unit: "kg", currentPrice: 61.9 },
    { name: "Tine Meierismør 1/2kg", weight: null, weight_unit: null, currentPrice: 53.9 },
  ];
  const last = (ean: string, offers: PricedProductInput[]) =>
    productPricePerKg(withSharedPackageSize(ean, offers).at(-1)!);

  it("gjenbruker størrelsen når butikkene er enige", () => {
    // 53,90 kr / 0,5 kg.
    expect(last("7038010010187", butter)).toMatchObject({
      ok: true,
      nokPerKg: 107.8,
      package: { weight: 500, unit: "g", source: "other_store" },
    });
  });

  it("«1 stk» viker for størrelsen de andre butikkene er enige om", () => {
    // 20 kr / 1 kg, ikke 20 kr / 2 g = 10 000 kr/kg.
    const sugar = [
      { name: "Sukker", weight: 1000, weight_unit: "g", currentPrice: 19 },
      { name: "Sukker", weight: 1, weight_unit: "stk", currentPrice: 20 },
    ];
    const offers = withSharedPackageSize("7038010000737", sugar);
    expect(productPricePerKg(offers[1]!, { gramPerPiece: 2 })).toMatchObject({
      nokPerKg: 20,
      package: { source: "other_store" },
    });
    // Er alle «1 stk», gjelder vekten per stykk: 20 kr / 200 g.
    const single = withSharedPackageSize("7038010000737", [sugar[1]!]);
    expect(productPricePerKg(single[0]!, { gramPerPiece: 200 })).toMatchObject({ nokPerKg: 100 });
  });

  it("avviser alle butikkene når de er klart uenige om størrelsen", () => {
    const [first, second, missing] = butter;
    const offers = withSharedPackageSize("7038010010187", [
      first!,
      { ...second!, name: "Smør 250 g", weight: 0.25 },
      missing!,
    ]);
    for (const offer of offers) {
      expect(productPricePerKg(offer)).toEqual({ ok: false, reason: "package_size_disputed" });
    }
    expect(offers[0]!.disputedSizes).toMatchObject([
      { weight: 0.25, unit: "kg" },
      { weight: 500, unit: "g" },
    ]);
  });

  it("små forskjeller mellom butikkene avviser ikke, men lånes heller ikke ut", () => {
    const offers = withSharedPackageSize("7038010010187", [
      { name: "Mais 160g", weight: 160, weight_unit: "g", currentPrice: 16 },
      { name: "Mais", weight: 140, weight_unit: "g", currentPrice: 14 },
      { name: "Mais", weight: null, weight_unit: null, currentPrice: 15 },
    ]);
    expect(offers.map((offer) => productPricePerKg(offer))).toMatchObject([
      { ok: true, nokPerKg: expect.closeTo(100, 5) as number },
      { ok: true, nokPerKg: expect.closeTo(100, 5) as number },
      { ok: false, reason: "missing_weight" },
    ]);
  });

  it("gamle priser og rader uten pris gjør ikke størrelsen omstridt", () => {
    const at = (date: string, price: number) => ({
      current_price: price,
      price_history: [{ price, date }],
    });
    // Oda har fersk pris på 125 g; de andre radene kan gjelde pakningen med lake eller en tidligere pakning.
    const offers = withSharedPackageSize("8052080430286", [
      {
        name: "Fersk burrata 125 g",
        weight: 125,
        weight_unit: "g",
        currentPrice: 50,
        ...at("2026-12-26T00:00:00Z", 50),
      },
      { name: "Burrata", weight: 280, weight_unit: "g" },
      { name: "Burrata", weight: 200, weight_unit: "g", ...at("2023-01-30T00:00:00Z", 40) },
    ]);
    // 50 kr / 0,125 kg.
    expect(productPricePerKg(offers[0]!)).toMatchObject({ ok: true, nokPerKg: 400 });
  });

  describe("vekt med og uten lake (#807)", () => {
    // Kassalapp 26.12.2026 for strekkode 7038010072864.
    const tine: PricedProductInput[] = [
      { name: "Mozzarella Norsk 225g Tine", weight: 225, weight_unit: "g", currentPrice: 33.5 },
      { name: "Mozzarella Norsk 225g Tine", weight: 225, weight_unit: "g", currentPrice: 33.9 },
      { name: "Norsk mozzarella 225 g", weight: 0.13, weight_unit: "kg", currentPrice: 31.8 },
      { name: "Mozzarella Norsk 225g Tine", weight: 225, weight_unit: "g", currentPrice: 35.9 },
    ];
    const withBrine = {
      name: "Norsk Mozzarella (125g) 225g Inklusive Lake Tine",
      weight: 225,
      weight_unit: "g",
    };

    it("bruker ostens vekt for alle butikkene når én rad oppgir begge vektene", () => {
      const prices = withSharedPackageSize("7038010072864", [...tine, withBrine])
        .slice(0, tine.length)
        .map((offer) => productPricePerKg(offer));
      // Pakkeprisen delt på 0,125 kg, regnet for hånd.
      [268, 271.2, 254.4, 287.2].forEach((nokPerKg, index) => {
        const price = prices[index]!;
        expect(price).toMatchObject({ ok: true, package: { weight: 125, source: "drained" } });
        expect(price.ok && price.nokPerKg).toBeCloseTo(nokPerKg, 5);
      });
    });

    it("anslår ikke ostens vekt når ingen rad oppgir den", () => {
      for (const offer of withSharedPackageSize("7038010072864", tine)) {
        expect(productPricePerKg(offer)).toEqual({ ok: false, reason: "package_size_disputed" });
      }
    });

    it.each([
      ["Norsk Mozzarella (8x125g) 2kg inklusive lake TINE", 1],
      ["Hoff Hermetiske Potetterninger 9.1kg Inkl Lake 6.3kg Poteter", 6.3],
    ])("leser vekten uten lake av «%s»", (name, kg) => {
      expect(productPricePerKg({ name, currentPrice: 100 })).toMatchObject({
        ok: true,
        packageKg: expect.closeTo(kg, 5) as number,
      });
    });

    it("gjetter ikke når navnet bare har én vekt", () => {
      const one = { name: "Mozzarella 225g inkl. lake", currentPrice: 30 };
      expect(productPricePerKg(one)).toEqual({ ok: false, reason: "drained_weight_unknown" });
    });

    const shop = { name: "Mozzarella 225g", weight: 225, weight_unit: "g", currentPrice: 30 };
    const stating = (grams: number) => ({
      ...shop,
      name: `Mozzarella (${grams}g) 225g inklusive lake`,
    });

    it("regner aldri av vekten med lake når radene er litt uenige om avrent vekt", () => {
      const offers = withSharedPackageSize("7038010072864", [stating(120), stating(125), shop]);
      const [first, second, third] = offers.map((offer) => productPricePerKg(offer));
      // 30 / 0,12 kg og 30 / 0,125 kg. Av nettovekten ville den tredje blitt 30 / 0,225 = 133 kr/kg.
      expect(first).toMatchObject({ ok: true, nokPerKg: expect.closeTo(250, 5) as number });
      expect(second).toMatchObject({ ok: true, nokPerKg: expect.closeTo(240, 5) as number });
      expect(third).toEqual({ ok: false, reason: "drained_weight_unknown" });
    });

    it.each([
      ["radene er klart uenige om avrent vekt", [stating(100), stating(125), shop]],
      // 200 g avrent kan ikke være i en pakning på 125 g; vekten gjelder trolig flere enheter.
      [
        "en pakning er klart mindre enn avrent vekt",
        [stating(200), { ...shop, weight: 125, name: "Mozzarella" }],
      ],
    ])("avviser alle når %s", (_, rows) => {
      for (const offer of withSharedPackageSize("7038010072864", rows)) {
        expect(productPricePerKg(offer)).toEqual({ ok: false, reason: "package_size_disputed" });
      }
    });

    it("anslår ikke avrent andel av en omstridt pakning", () => {
      const olives = (grams: number) => ({
        name: "Grønne oliven uten stein",
        weight: grams,
        weight_unit: "g",
        currentPrice: 30,
      });
      const ctx = { allowDrainedFraction: true };
      const price = (rows: PricedProductInput[]) =>
        withSharedPackageSize("7038010000737", rows).map((offer) => productPricePerKg(offer, ctx));
      // Enige butikker anslås som før: 170,1 g av 430,9 g i standarden, altså 30 / (0,3 × 0,3948) = 253 kr/kg.
      expect(price([olives(300), olives(300)])[0]).toMatchObject({
        ok: true,
        nokPerKg: expect.closeTo(253.3, 0) as number,
        package: { source: "drained_estimated" },
      });
      for (const result of price([olives(150), olives(300)])) {
        expect(result).toEqual({ ok: false, reason: "package_size_disputed" });
      }
    });

    it("en rad uten pris gjør ikke vekten omstridt, heller ikke når ingen rad har dato", () => {
      const offers = withSharedPackageSize("8052080430286", [
        { name: "Fersk burrata", weight: 125, weight_unit: "g", currentPrice: 50 },
        { name: "Burrata", weight: 250, weight_unit: "g" },
      ]);
      // 50 kr / 0,125 kg.
      expect(productPricePerKg(offers[0]!)).toMatchObject({ ok: true, nokPerKg: 400 });
    });
  });

  it("gjenbruker ikke for butikkenes egne koder", () => {
    for (const ean of ["4664", "2000407300008", "23753329", "0212345678901"]) {
      expect(last(ean, butter)).toEqual({ ok: false, reason: "missing_weight" });
    }
  });

  it("låner ikke bort en størrelse som strider mot navnet, eller vekt fra varer i lake", () => {
    const missing = { name: "Mais 3pk", weight: null, weight_unit: null, currentPrice: 51.9 };
    const wrong = { name: "Mais 3pk 450g", weight: 450000, weight_unit: "g", currentPrice: 66.9 };
    expect(productPricePerKg(withSharedPackageSize("3083681127621", [wrong, missing])[1]!)).toEqual(
      { ok: false, reason: "missing_weight" },
    );
    // Avrent vekt i beskrivelsen gjelder strekkoden, så den andre butikken får den og ikke nettovekten.
    const drained = {
      name: "Mais 340g",
      description: "Avrent vekt: 285 g",
      weight: 340,
      weight_unit: "g",
      currentPrice: 20,
    };
    expect(
      productPricePerKg(withSharedPackageSize("3083681127621", [drained, missing])[1]!),
    ).toMatchObject({ ok: true, package: { weight: 285, unit: "g", source: "drained" } });
    const brine = { name: "Fetaost i lake 400g", weight: 400, weight_unit: "g", currentPrice: 50 };
    // Samme strekkode ligger i lake også der navnet ikke sier det.
    expect(productPricePerKg(withSharedPackageSize("7038010000737", [brine, missing])[1]!)).toEqual(
      { ok: false, reason: "drained_weight_unknown" },
    );
  });
});
