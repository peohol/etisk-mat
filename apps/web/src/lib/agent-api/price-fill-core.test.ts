import { describe, expect, it } from "vitest";
import {
  parseMarkedPriceLookupKey,
  type IngredientPriceSnapshot,
  type PriceItemForm,
  type PriceObservation,
} from "@etisk-mat/domain";
import {
  expandPriceSnapshots,
  KassalappRateLimitError,
  productsByEan,
  SEED_PRICE_EXPANSION,
  type KassalappProduct,
  type KassalappSearchPage,
} from "@etisk-mat/public-data";
import {
  agentPriceSnapshot,
  createCallLimiter,
  describePriceObservation,
  DRAINED_SHARE_NOTE,
  ingredientIdsForBarcode,
  isSameAgentPriceFill,
  kassalappErrorMessage,
  kassalappPriceStatus,
  observePrice,
  presentCurrentPrice,
  priceMassContext,
  priceWriteBlocker,
  priceAssumptionNotes,
  rankCompletedCandidates,
  rankPriceCandidates,
  READY_STOCK_NOTE,
  searchPriceProducts,
  searchPriceTerms,
  storedPriceRationale,
  toPriceCandidate,
  UNCHECKED_ROWS_CAVEAT,
  usesAssumedDensity,
  WATER_DENSITY_ASSUMPTION_NOTE,
  WATER_DENSITY_GRAM_PER_ML,
} from "./price-fill-core";

function product(
  ean: string,
  price: number,
  weight: number,
  unit = "g",
  store = "Meny",
  storeCode = "MENY_NO",
): KassalappProduct {
  return {
    name: `Vare ${ean}`,
    ean,
    current_price: price,
    weight,
    weight_unit: unit,
    store: { name: store, code: storeCode },
  } as KassalappProduct;
}

/** Treffene på ett søkeord. */
const found = (query: string, products: KassalappProduct[]) => ({
  query,
  products,
  hasMore: false,
});

const CATALOGUE: Record<string, KassalappProduct[]> = {
  "7038010000737": [
    product("7038010000737", 40, 1000),
    product("7038010000737", 36, 1000, "g", "Rema"),
  ],
  "7311041013663": [product("7311041013663", 30, 500)],
  "7000000000001": [product("7000000000001", 25, 1, "l")],
  // Gourmetvare: 300 kr/kg, langt over hovedvaren (36 kr/kg).
  "7000000000002": [product("7000000000002", 30, 100)],
  "7000000000003": [
    { ...product("7000000000003", 30, 340), name: "Grønne oliven uten stein 340g" },
  ],
};

const noStoreProduct = async () => undefined;

/** Alt i pakningen kan spises, med mindre testen sier noe annet. */
const marked = (eans: string[], itemForm: PriceItemForm = "edible") =>
  eans.map((ean) => ({ codes: [ean], itemForm }));

const observe = (eans: string[], ctx = {}) =>
  observePrice({
    ingredientId: "ing-mvt-bulgur",
    items: marked(eans),
    ctx,
    retrievedAt: "2026-12-09T03:00:00.000Z",
    fetchById: noStoreProduct,
    fetchByEan: async (ean) => CATALOGUE[ean] ?? [],
  });

describe("prisversjon fra agentens strekkoder", () => {
  it("hovedvaren gir butikken i midten (nedre median), ikke en enkelt utsalgsbutikk", async () => {
    const result = await observe(["7038010000737"]);
    expect(result).toMatchObject({ ok: true, observation: { nokPerKg: 36, store: "Rema" } });
    if (result.ok) expect(result.observation.nokPerKgLow).toBeUndefined();
    const withOutlet = await observePrice({
      ingredientId: "ing-mvt-bulgur",
      items: marked(["7038010000737"]),
      ctx: {},
      retrievedAt: "2026-12-09T03:00:00.000Z",
      fetchById: noStoreProduct,
      fetchByEan: async () => [
        product("7038010000737", 10, 1000, "g", "Utsalg"),
        product("7038010000737", 36, 1000, "g", "Rema"),
        product("7038010000737", 40, 1000, "g", "Meny"),
      ],
    });
    expect(withOutlet).toMatchObject({ ok: true, observation: { nokPerKg: 36, store: "Rema" } });
  });

  // Pakkepris og dato per butikk fra Kassalapp 26.12.2026.
  type ButterOffer = readonly [store: string, price: number, day: string];
  const BUTTER: readonly ButterOffer[] = [
    ["Joker", 69.9, "2026-12-25"],
    ["Coop", 53.9, "2023-01-30"],
    ["SPAR", 69.9, "2026-12-25"],
    ["Meny", 68.9, "2026-12-25"],
    ["Oda", 61.9, "2026-12-25"],
    ["Bunnpris", 64.9, "2026-12-25"],
    ["KIWI", 47.2, "2023-04-14"],
  ];
  const butter = (rows: readonly ButterOffer[]) =>
    rows.map(([store, price, day]) => ({
      ...product("7038010010187", price, 500, "g", store),
      name: "Meierismør 500g Tine",
      current_price: { price, date: `${day}T08:00:00.000Z` },
    }));
  const observeButter = (rows: readonly ButterOffer[]) =>
    observePrice({
      ingredientId: "ing-mvt-smor",
      items: marked(["7038010010187"]),
      ctx: {},
      retrievedAt: "2026-12-26T07:00:00.000Z",
      fetchById: noStoreProduct,
      fetchByEan: async () => butter(rows),
    });

  it("butikker med flere år gammel pris teller ikke med, og nevnes med dato (#640)", async () => {
    const result = await observeButter(BUTTER);
    // For hånd: de fem ferske er 61,90, 64,90, 68,90, 69,90 og 69,90. Midten er 68,90 / 0,5 kg.
    expect(result).toMatchObject({
      ok: true,
      observation: {
        nokPerKg: 137.8,
        store: "Meny",
        sourcePriceDate: "2026-12-25T08:00:00.000Z",
        sourceStoreCount: 5,
      },
    });
    if (!result.ok) return;
    expect(result.notes).toEqual([expect.stringContaining("Coop (2023-01-30), KIWI (2023-04-14)")]);

    const [first, ...rest] = butter(BUTTER);
    const candidate = toPriceCandidate([first!, ...rest], {}, "2026-12-26T07:00:00.000Z");
    expect(candidate).toMatchObject({ nokPerKg: 137.8, store: "Meny", flags: [] });
    expect(
      candidate.stores
        .filter((s) => s.notCountedReason?.includes("dager gammel"))
        .map((s) => s.store),
    ).toEqual(["Coop", "KIWI"]);
  });

  it("har ingen butikk fersk pris, brukes de nyeste, og det sies fra (#640)", async () => {
    const old: readonly ButterOffer[] = [
      ["Coop", 53.9, "2025-01-30"],
      ["KIWI", 47.2, "2025-04-14"],
    ];
    const result = await observeButter(old);
    // Nedre av to: 47,20 / 0,5 kg.
    expect(result).toMatchObject({
      ok: true,
      observation: { nokPerKg: 94.4, store: "KIWI", sourceStoreCount: 2 },
      notes: [expect.stringContaining("Prisen er fra 2025-04-14")],
    });
    const [first, ...rest] = butter(old);
    expect(toPriceCandidate([first!, ...rest], {}, "2026-12-26T07:00:00.000Z").flags).toEqual([
      "gammel pris",
    ]);
  });

  it("en pris over tre år kan ikke velges som hovedvare", async () => {
    const expired = BUTTER.filter(([, , day]) => day.startsWith("2023"));
    expect(await observeButter(expired)).toMatchObject({
      ok: false,
      code: "invalid_lookup",
      message: expect.stringMatching(/2023-04-14.*over 3 år/),
    });
    const [first, ...rest] = butter(expired);
    expect(toPriceCandidate([first!, ...rest], {}, "2026-12-26T07:00:00.000Z").flags).toEqual([
      "for gammel pris (over 3 år)",
    ]);
  });

  it("en sammenlignbar vare uten fersk pris trekker ikke spennet ned når hovedvaren er fersk (#640)", async () => {
    const observeWith = (mainDay: string, oldDay = "2025-04-14") => {
      const at = (ean: string, price: number, day: string) => ({
        ...product(ean, price, 1000),
        current_price: { price, date: `${day}T08:00:00.000Z` },
      });
      const offers: Record<string, ReturnType<typeof at>[]> = {
        "7038010000737": [at("7038010000737", 60, mainDay)],
        "7311041013663": [at("7311041013663", 70, "2026-12-25")],
        "7038010010187": [at("7038010010187", 40, oldDay)],
      };
      return observePrice({
        ingredientId: "ing-mvt-bulgur",
        items: marked(Object.keys(offers)),
        ctx: {},
        retrievedAt: "2026-12-26T07:00:00.000Z",
        fetchById: noStoreProduct,
        fetchByEan: async (ean) => offers[ean] ?? [],
      });
    };
    const fresh = await observeWith("2026-12-25");
    expect(fresh).toMatchObject({
      ok: true,
      observation: { nokPerKg: 60, nokPerKgLow: 60, nokPerKgHigh: 70, bandSampleSize: 2 },
    });
    if (fresh.ok) expect(fresh.notes.at(-1)).toContain("fordi prisen er gammel");
    // Er hovedvaren selv gammel, er også de andre gamle prisene med.
    expect(await observeWith("2025-04-14")).toMatchObject({
      ok: true,
      observation: { nokPerKg: 60, nokPerKgLow: 40, nokPerKgHigh: 70, bandSampleSize: 3 },
    });
    // En pris over tre år er aldri med.
    const expired = await observeWith("2025-04-14", "2023-04-14");
    expect(expired).toMatchObject({
      ok: true,
      observation: { nokPerKg: 60, nokPerKgLow: 60, nokPerKgHigh: 70, bandSampleSize: 2 },
    });
    if (expired.ok) expect(expired.notes.join(" ")).toContain("Priser over 3 år brukes ikke");
  });

  it("sammenlignbare varer gir typisk spenn rundt hovedtallet", async () => {
    const result = await observe(["7038010000737", "7311041013663"]);
    expect(result).toMatchObject({
      ok: true,
      observation: { nokPerKg: 36, nokPerKgLow: 36, nokPerKgHigh: 60, bandSampleSize: 2 },
    });
  });

  it("spennvarer som faller utenfor typisk spenn, nevnes i svaret", async () => {
    const result = await observe(["7038010000737", "7311041013663", "7000000000002"]);
    if (!result.ok) throw new Error("forventet pris");
    expect(result.observation).toMatchObject({ nokPerKgHigh: 60, bandSampleSize: 2 });
    expect(result.notes).toHaveLength(1);
    expect(result.notes[0]).toContain("7000000000002");
    expect(result.notes[0]).toContain("utelatt");
    const summary = describePriceObservation("Bulgur", result.observation, undefined, result.notes);
    expect(summary).toContain("Merk:");

    const noBand = await observe(["7038010000737", "7000000000002"]);
    if (!noBand.ok) throw new Error("forventet pris");
    expect(noBand.observation.nokPerKgLow).toBeUndefined();
    expect(noBand.notes.join(" ")).toContain("Ingen «typisk spenn»");

    const plain = await observe(["7038010000737", "7311041013663"]);
    expect(plain).toMatchObject({ ok: true, notes: [] });
  });

  it("vare i lake uten avrent vekt avvises med grunnen", async () => {
    const result = await observe(["7000000000003"]);
    expect(result).toMatchObject({ ok: false, code: "invalid_lookup" });
    if (!result.ok) expect(result.message).toContain("avrent vekt");
  });

  it("ukjent strekkode eller vare som ikke kan regnes om avvises", async () => {
    expect(await observe(["7999999999999"])).toMatchObject({ ok: false, code: "invalid_lookup" });
    // Volumvare uten tetthet på ingrediensen.
    expect(await observe(["7000000000001"])).toMatchObject({ ok: false, code: "invalid_lookup" });
    expect(await observe(["7000000000001"], { densityGramPerMl: 1 })).toMatchObject({
      ok: true,
      observation: { nokPerKg: 25 },
    });
  });

  it("nettverksfeil gir error, ikke en pris", async () => {
    const result = await observePrice({
      ingredientId: "x",
      items: marked(["7038010000737"]),
      ctx: {},
      retrievedAt: "2026-12-09T03:00:00.000Z",
      fetchById: noStoreProduct,
      fetchByEan: async () => {
        throw new Error("401");
      },
    });
    expect(result).toMatchObject({ ok: false, code: "error" });
  });
});

describe("kandidater og underkjenning", () => {
  it("kandidaten viser kodens kr/kg og flagger ikke-representative varer", () => {
    const candidate = toPriceCandidate(
      [{ ...product("7038010000737", 40, 500), name: "Økologisk bulgur 500g" } as KassalappProduct],
      {},
    );
    expect(candidate).toMatchObject({ nokPerKg: 80, notConvertibleReason: null });
    expect(candidate.flags).toContain("økologisk");
    const noWeight = toPriceCandidate(
      [{ name: "Bulgur", current_price: 30 } as KassalappProduct],
      {},
    );
    expect(noWeight).toMatchObject({
      nokPerKg: null,
      notConvertibleReason: "mangler pakningsstørrelse",
    });
    const olives = toPriceCandidate(
      [
        {
          ...product("7000000000004", 30, 340),
          name: "Kalamata oliven 340g",
          description: "Avrent vekt: 200 g.",
        } as KassalappProduct,
      ],
      {},
    );
    expect(olives).toMatchObject({
      nokPerKg: 150,
      packageWeight: 200,
      packageUnit: "g",
      drainedWeight: true,
    });
    const bunch = toPriceCandidate(
      [{ ...product("7000000000005", 25, 1, "stk"), name: "Dill bunt" } as KassalappProduct],
      { gramPerPiece: 5 },
    );
    expect(bunch.nokPerKg).toBeNull();
    expect(bunch.notConvertibleReason).toContain("bunt");
  });

  /** Butikkrad med id og navn, slik søket gir dem. */
  let nextId = 1;
  const offer = (
    name: string,
    ean: string,
    price: number,
    grams: number,
    store = "Meny",
    category?: string[],
  ) =>
    ({
      ...product(ean, price, grams, "g", store),
      id: nextId++,
      name,
      ...(category ? { category: category.map((c) => ({ name: c })) } : {}),
    }) as KassalappProduct;

  it("samme strekkode blir én kandidat med alle butikkene, og butikken i midten gir prisen (#637)", () => {
    const rows = [
      offer("Bulgur 500g Jasmin", "1111111111111", 30, 500, "Meny"),
      offer("Bulgur 500g Jasmin", "1111111111111", 20, 500, "Spar"),
      offer("Bulgur 500g Jasmin", "1111111111111", 25, 500, "Joker"),
    ];
    // Siste rad kommer to ganger, slik den gjør når begge søkene finner den.
    const candidates = rankPriceCandidates([found("bulgur", [...rows, rows[2]!])], {});
    expect(candidates).toHaveLength(1);
    // For hånd: 60, 40 og 50 kr/kg → midten er 50 (Joker).
    expect(candidates[0]).toMatchObject({
      nokPerKg: 50,
      store: "Joker",
      packagePriceNok: 25,
      stores: [
        { store: "Meny", packagePriceNok: 30, nokPerKg: 60 },
        { store: "Spar", packagePriceNok: 20, nokPerKg: 40 },
        { store: "Joker", packagePriceNok: 25, nokPerKg: 50 },
      ],
    });
  });

  it("treff på flere søkeord slås sammen, og viser hvilke ord som fant varen (#638)", () => {
    const santaMaria = offer("Cayennepepper 30g Santa Maria", "7311310031234", 30, 30);
    const candidates = rankPriceCandidates(
      [
        found("kajennepepper", [offer("Pepperblanding 100g", "7311310030001", 40, 100)]),
        found("cayennepepper", [santaMaria]),
        found("cayenne", [santaMaria]),
      ],
      {},
    );
    // Navnet passer ett av ordene, så varen kommer først selv om det første ordet ikke fant den.
    expect(candidates.map(({ name, matchedTerms }) => [name, matchedTerms])).toEqual([
      ["Cayennepepper 30g Santa Maria", ["cayennepepper", "cayenne"]],
      ["Pepperblanding 100g", ["kajennepepper"]],
    ]);
  });

  it("når kvoten tar slutt eller et søk feiler, beholdes treffene og resten meldes (#638)", async () => {
    const page = { products: [offer("Vare", "7311310031234", 30, 30)], hasMore: false };
    const run = (quota: number, failOn?: string) =>
      searchPriceTerms({
        queries: ["en", "to", "tre"],
        takeCall: () => (quota-- > 0 ? 0 : 30),
        search: async (query) => {
          if (query === failOn) throw new Error("nede");
          return page;
        },
      });
    expect(await run(2)).toMatchObject({
      ok: true,
      searches: [{ query: "en" }, { query: "to" }],
      skipped: ["tre"],
    });
    expect(await run(9, "to")).toMatchObject({
      ok: true,
      searches: [{ query: "en" }],
      skipped: ["to", "tre"],
    });
    expect(await run(0)).toMatchObject({ ok: false, code: "unavailable" });
    expect(await run(9, "en")).toMatchObject({ ok: false, code: "error" });
  });

  it("varer uten strekkode velges med id og butikk, og slås ikke sammen (#637, #639)", () => {
    // Faktiske treff på «sukker» 26.12.2026: tom kode og kort butikkode.
    const candidates = rankPriceCandidates(
      [
        found(
          "sukker",
          [
            offer("Kakemiks uten sukker glutenfri", "", 58, 440),
            offer("Fanta Lemon u/Sukker 0,33l", "1277", 309, 6600),
            offer("Sukker 1kg Eldorado", "7311041000359", 38, 1000),
          ].map((row) => ({ ...row, store: { name: "Meny" } })),
        ),
      ],
      {},
    );
    // Radene mangler butikkode, så varene uten strekkode kan ikke velges.
    expect(candidates.map((c) => c.name)).toEqual(["Sukker 1kg Eldorado"]);
    const [joker, spar] = rankPriceCandidates(
      [found("hodekål", [CABBAGE.joker, CABBAGE.spar])],
      {},
    );
    // Samme korte kode, men to kandidater: 39,80 og 29,80 kr for 2 kg.
    expect([joker, spar]).toMatchObject([
      { ean: null, shortCode: "3166", lookupCode: "5251@JOKER_NO", nokPerKg: 19.9 },
      { ean: null, shortCode: "3166", lookupCode: "10265@SPAR_NO", nokPerKg: 14.9 },
    ]);
    expect(candidates[0]).toMatchObject({ lookupCode: "7311041000359", shortCode: null });
  });

  it("hverdagsvaren kommer først og barnemat sist, uansett rekkefølgen i Kassalapp (#637)", () => {
    const candidates = rankPriceCandidates(
      [
        found("melk", [
          offer("Hippis Eple Banan 100g", "1000000000001", 21, 100, "Meny", [
            "Barneprodukter",
            "Barnedessert",
          ]),
          offer("Melkesjokolade 200g Freia", "1000000000002", 55, 200),
          offer("Sjokolade m/ melk 100g", "1000000000003", 30, 100),
          offer("Lettmelk 1kg", "1000000000004", 25, 1000),
          offer("Melk 1kg", "1000000000005", 25, 1000),
        ]),
      ],
      {},
    );
    expect(candidates.map((c) => c.name)).toEqual([
      "Melk 1kg",
      "Lettmelk 1kg",
      "Sjokolade m/ melk 100g",
      "Melkesjokolade 200g Freia",
      "Hippis Eple Banan 100g",
    ]);
    expect(candidates.at(-1)).toMatchObject({
      flags: ["barnemat"],
      category: "Barneprodukter › Barnedessert",
    });
    const [banana] = rankPriceCandidates(
      [
        found("banan", [
          offer("Smoothie Banan 90g", "1000000000006", 15, 90),
          offer("Bananer Kg", "1000000000007", 20, 1000),
        ]),
      ],
      {},
    );
    expect(banana?.name).toBe("Bananer Kg");
  });

  it("bare agentens egen, uendrede versjon kan trekkes tilbake", async () => {
    const result = await observe(["7038010000737"]);
    if (!result.ok) throw new Error("forventet pris");
    const stored: IngredientPriceSnapshot = {
      ...agentPriceSnapshot(result.observation, "7038010000737", "Vanlig bulgur.", "agent-api"),
      id: "00000000-0000-4000-8000-000000000001",
      createdAt: "2026-12-09T03:00:00.000Z",
      retractedAt: null,
      retractedReason: null,
    };
    expect(isSameAgentPriceFill(stored, "7038010000737", "Vanlig bulgur.")).toBe(true);
    expect(isSameAgentPriceFill(stored, "7311041013663", "Vanlig bulgur.")).toBe(false);
    expect(
      isSameAgentPriceFill({ ...stored, origin: "import" }, "7038010000737", "Vanlig bulgur."),
    ).toBe(false);
    expect(isSameAgentPriceFill(undefined, "7038010000737", "Vanlig bulgur.")).toBe(false);
  });
});

/** Gjeldende pris slik agenten ser den, når prisen er i bruk som den er. */
const shown = (
  observation: PriceObservation,
  edibleFraction: number | undefined,
  snapshot?: IngredientPriceSnapshot,
) => {
  const prices = new Map([[observation.ingredientId, observation]]);
  return presentCurrentPrice(
    observation.ingredientId,
    {
      ...SEED_PRICE_EXPANSION,
      storedByIngredientId: prices,
      observationByIngredientId: prices,
    },
    snapshot,
    edibleFraction,
  );
};

describe("gjeldende pris når butikkprisen er gammel", () => {
  const tomato = (sourcePriceDate: string | null) => {
    const prices = expandPriceSnapshots(
      [
        {
          ...OBSERVATION_FOR_ASSUMPTION,
          ingredientId: "ing-mvt-tomat",
          nokPerKg: 59.9,
          basis: "weight",
          itemForm: "edible",
          sourcePriceDate,
          sourceRecordId: "src-kassalapp",
          origin: "agent",
          lookupKey: "7038010000737:renset",
          rationale: "Vanlig tomat.",
          createdBy: "test",
          id: "00000000-0000-4000-8000-000000000001",
          createdAt: "2026-12-09T03:00:00.000Z",
          retractedAt: null,
          retractedReason: null,
        },
      ],
      { now: new Date("2026-12-26T12:00:00.000Z") },
    );
    return {
      price: presentCurrentPrice("ing-mvt-tomat", prices, undefined, undefined),
      status: kassalappPriceStatus("ing-mvt-tomat", prices),
    };
  };

  it("viser butikkprisen og den justerte prisen oppskriftene bruker", () => {
    // SSB «Tomater»: 106,7 i august og 111,1 i november 2026. 59,90 × 111,1 ÷ 106,7 = 62,37.
    expect(tomato("2026-08-19T07:00:00.000Z")).toMatchObject({
      status: "active",
      price: {
        nokPerKg: 59.9,
        nokPerEdibleKg: 62.37,
        ageNote: expect.stringContaining("«Tomater» til 2026M11"),
      },
    });
  });

  it("over tre år: butikkprisen vises, men brukes ikke", () => {
    expect(tomato("2023-08-19T07:00:00.000Z")).toMatchObject({
      status: "expired",
      price: {
        nokPerKg: 59.9,
        nokPerEdibleKg: null,
        ageNote: expect.stringContaining("mangler pris"),
      },
    });
  });

  it("ukjent dato: prisen brukes som den er, og det sies fra", () => {
    expect(tomato(null).price).toMatchObject({
      nokPerEdibleKg: 59.9,
      ageNote: expect.stringContaining("Prisdatoen er ukjent"),
    });
  });
});

/** En butikkrad slik Kassalapp gir den, med butikkode og prisdato. */
const storeProduct = (
  id: number,
  storeCode: string,
  store: string,
  ean: string | null,
  name: string,
  price: number,
  grams: number,
  day = "2026-12-26",
) =>
  ({
    id,
    ean,
    name,
    current_price: price,
    price_history: [{ price, date: `${day}T08:00:00.000Z` }],
    weight: grams,
    weight_unit: "g",
    store: { name: store, code: storeCode },
  }) as unknown as KassalappProduct;
/** Hodekål i Kassalapp 26.12.2026: samme korte kode i to butikker, en annen hos Bunnpris. */
const CABBAGE = {
  joker: storeProduct(5251, "JOKER_NO", "Joker", "3166", "Hodekål pr Kg", 39.8, 2000),
  spar: storeProduct(10265, "SPAR_NO", "SPAR", "3166", "Hodekål pr Kg", 29.8, 2000),
  bunnpris: storeProduct(53233, "BUNNPRIS", "Bunnpris", "3050", "HODEKÅL", 22.35, 1500),
  organic: storeProduct(16106, "MENY_NO", "Meny", "93050", "Hodekål Økologisk pr Kg", 40.76, 1780),
};

describe("varer uten strekkode (#639)", () => {
  const EAN = "2000500000005";
  const byEan: Record<string, KassalappProduct[]> = {
    [EAN]: [
      storeProduct(1, "SPAR_NO", "SPAR", EAN, "Hodekål", 59.8, 2000, "2026-08-19"),
      storeProduct(2, "MENY_NO", "Meny", EAN, "Hodekål", 45.8, 2000),
    ],
  };
  const odaBasil = storeProduct(29080, "ODA_NO", "Oda", null, "Fersk basilikum i Pose", 24.9, 20);
  const withEan = storeProduct(77, "ODA_NO", "Oda", "7038010000737", "Hodekål 1kg", 20, 1000);
  const old = storeProduct(78, "COOP_NO", "Coop", "5572", "Hodekål", 32.85, 1000, "2025-01-30");
  const expensive = storeProduct(79, "KIWI", "KIWI", "1", "Hodekål snittet", 60, 1000);
  const noWeight = {
    ...storeProduct(80, "KIWI", "KIWI", "4747", "Hodekål stykk", 8.9, 1),
    weight: null,
  };
  const all = [...Object.values(CABBAGE), odaBasil, withEan, old, expensive, noWeight];
  const pick = (lookupKey: string) =>
    observePrice({
      ingredientId: "ing-mvt-hodekal",
      items: parseMarkedPriceLookupKey(lookupKey)!,
      ctx: {},
      retrievedAt: "2026-12-26T10:00:00.000Z",
      fetchByEan: async (ean) => byEan[ean] ?? [],
      fetchById: async (id) => all.find((product) => product.id === id),
    });

  it("én butikkvare gir prisen i den butikken, og svaret sier det", async () => {
    const result = await pick("29080@ODA_NO:renset");
    // For hånd: 24,90 kr / 0,020 kg = 1245 kr/kg.
    expect(result).toMatchObject({
      ok: true,
      observation: {
        ean: null,
        nokPerKg: 1245,
        store: "Oda",
        sourceStoreCount: 1,
        sourcePriceDate: "2026-12-26T08:00:00.000Z",
      },
      notes: [expect.stringContaining("gjelder bare Oda")],
    });
  });

  it("samme vare under flere koder gir butikken i midten blant de ferske", async () => {
    const result = await pick(`5251@JOKER_NO+53233@BUNNPRIS+${EAN}:hel`);
    // For hånd: Joker 19,90, Bunnpris 14,90 og Meny 22,90. SPARs pris fra august (29,90) teller ikke.
    expect(result).toMatchObject({
      ok: true,
      observation: { nokPerKg: 19.9, store: "Joker", ean: null, sourceStoreCount: 3 },
    });
    if (!result.ok) return;
    expect(result.notes.join(" ")).toContain("Joker «Hodekål pr Kg» 19.9");
    expect(result.notes.join(" ")).toContain("SPAR (2026-08-19)");
  });

  it("id-en må høre til butikken agenten oppga, og finnes", async () => {
    const wrongStore = await pick("5251@SPAR_NO:hel");
    expect(wrongStore).toMatchObject({ ok: false, code: "invalid_lookup" });
    if (!wrongStore.ok) expect(wrongStore.message).toContain("JOKER_NO, ikke SPAR_NO");
    expect(await pick("999@SPAR_NO:hel")).toMatchObject({
      message: "Fant ingen vare med kode 999@SPAR_NO i Kassalapp.",
    });
  });

  it("en vare med strekkode velges med strekkoden, så alle butikkene teller", async () => {
    expect(await pick("77@ODA_NO:hel")).toMatchObject({
      code: "invalid_lookup",
      message: expect.stringContaining("Bruk 7038010000737"),
    });
  });

  it("vekt kreves for hver kode, også når de andre kodene har den", async () => {
    expect(await pick("5251@JOKER_NO+80@KIWI:hel")).toMatchObject({
      code: "invalid_lookup",
      message: expect.stringContaining("Hodekål stykk"),
    });
  });

  it("samme butikk to ganger og en pris langt fra de andre avvises", async () => {
    expect(await pick(`16106@MENY_NO+${EAN}:hel`)).toMatchObject({
      code: "invalid_lookup",
      message: expect.stringContaining("Meny har fersk pris både på"),
    });
    // Midten er 14,90, og 60 er over 2,5 × 14,90 = 37,25.
    expect(await pick("53233@BUNNPRIS+10265@SPAR_NO+79@KIWI:hel")).toMatchObject({
      code: "invalid_lookup",
      message: expect.stringContaining("Hodekål snittet"),
    });
  });

  it("bare gammel pris brukes, men det sies fra", async () => {
    const result = await pick("78@COOP_NO:hel");
    expect(result).toMatchObject({ ok: true, observation: { nokPerKg: 32.85 } });
    if (result.ok) expect(result.notes.join(" ")).toContain("Ingen butikk har en fersk pris");
  });
});

describe("hvem agenten kan skrive over", () => {
  it("fill_gap uten brukbar Kassalapp-pris, update_price bare med", () => {
    expect(priceWriteBlocker("fill", null)).toBeNull();
    expect(priceWriteBlocker("fill", "active")).toMatchObject({ code: "already_covered" });
    expect(priceWriteBlocker("update", "active")).toBeNull();
    // For gammel pris: hullet kan fylles, og prisen kan oppdateres.
    expect(priceWriteBlocker("fill", "expired")).toBeNull();
    expect(priceWriteBlocker("update", "expired")).toBeNull();
    // Bare redaktør-pris (ingen Kassalapp-pris): agenten får ikke legge seg over den.
    expect(priceWriteBlocker("update", null)).toMatchObject({ code: "ineligible" });
  });
});

const OBSERVATION_FOR_ASSUMPTION: PriceObservation = {
  ingredientId: "ing-vaniljeekstrakt",
  ean: "7038010000737",
  productName: "Vaniljeekstrakt 50 ml",
  store: "Meny",
  nokPerKg: 1200,
  currency: "NOK",
  sourcePrice: 60,
  packageWeight: 50,
  packageUnit: "ml",
  weightSource: "field",
  basis: "volume",
  url: null,
  retrievedAt: "2026-12-09T18:00:00.000Z",
};

describe("tetthet og visning av gjeldende pris", () => {
  it("volumvarer uten egen tetthet får den fra en godkjent kilde (kjernemelk via FAO)", () => {
    expect(priceMassContext({ id: "x", canonicalName: "Kjernemelk" })).toMatchObject({
      densityGramPerMl: 1.022,
    });
    // Ingrediensens egne tall går foran kilden.
    expect(
      priceMassContext({ id: "x", canonicalName: "Kjernemelk", densityGramPerMl: 1.03 }),
    ).toMatchObject({ densityGramPerMl: 1.03 });
    // Ingen godkjent kilde: ingen tetthet (ingen gjetting).
    expect(priceMassContext({ id: "x", canonicalName: "Vaniljeekstrakt" })).toEqual({});
  });

  it("redaksjonens regel gir vannets tetthet bare når ingen kilde har den, og merker antakelsen", () => {
    const vanilla = priceMassContext(
      { id: "x", canonicalName: "Vaniljeekstrakt" },
      { assumeWaterDensity: true },
    );
    expect(vanilla).toEqual({ densityGramPerMl: WATER_DENSITY_GRAM_PER_ML, densityAssumed: true });
    // En kildebelagt tetthet går alltid foran antakelsen.
    expect(
      priceMassContext({ id: "x", canonicalName: "Kjernemelk" }, { assumeWaterDensity: true }),
    ).toEqual({ densityGramPerMl: 1.022 });
  });

  it("antakelsen merkes også når den er lagt inn som et datalån fra vann (#582)", () => {
    const borrowed = { id: "x", canonicalName: "Vaniljeekstrakt", densityGramPerMl: 1 };
    expect(priceMassContext(borrowed, { assumeWaterDensity: true, borrowedDensity: 1 })).toEqual({
      densityGramPerMl: 1,
      densityAssumed: true,
    });
    // Uten regelen, eller når lånet kommer fra en annen vare, er tettheten et vanlig datalån.
    expect(priceMassContext(borrowed, { borrowedDensity: 1 })).toEqual({ densityGramPerMl: 1 });
    expect(
      priceMassContext(
        { ...borrowed, densityGramPerMl: 1.02 },
        { assumeWaterDensity: true, borrowedDensity: 1.02 },
      ),
    ).toEqual({ densityGramPerMl: 1.02 });
  });

  it("begrunnelsen får fast merknad om antakelsen, og underkjenning kjenner den igjen", () => {
    const stored = storedPriceRationale("Vanlig vaniljeekstrakt.", [WATER_DENSITY_ASSUMPTION_NOTE]);
    expect(stored).toBe(`Vanlig vaniljeekstrakt. ${WATER_DENSITY_ASSUMPTION_NOTE}`);
    expect(storedPriceRationale("Vanlig vaniljeekstrakt.", [])).toBe("Vanlig vaniljeekstrakt.");
    expect(storedPriceRationale("x".repeat(2000), [WATER_DENSITY_ASSUMPTION_NOTE])).toHaveLength(
      2000,
    );
    const snapshot = {
      ...agentPriceSnapshot(OBSERVATION_FOR_ASSUMPTION, "7038010000737", stored, "arbeid"),
      id: "6f1c1e4a-1d2b-4c3d-8e9f-0a1b2c3d4e5f",
      createdAt: "2026-12-09T18:00:00.000Z",
      retractedAt: null,
      retractedReason: null,
    };
    expect(isSameAgentPriceFill(snapshot, "7038010000737", "Vanlig vaniljeekstrakt.")).toBe(true);
    expect(isSameAgentPriceFill(snapshot, "7038010000737", "Annen begrunnelse.")).toBe(false);
  });

  it("vekt uten væske fra ingredienslisten merkes og kjennes igjen ved underkjenning (#870)", async () => {
    const ean = "7311041084380";
    const mushrooms = {
      ...product(ean, 9.9, 184),
      name: "Champignon skivet 184g",
      category: [{ name: "Hermetisk sopp" }],
      ingredients: "Champignon 62 %, vann, salt, surhetsregulerende middel e330.",
    } as KassalappProduct;
    // 9,90 / (0,184 × 0,62) = 86,78
    expect(toPriceCandidate([mushrooms], {})).toMatchObject({
      nokPerKg: 86.78,
      drainedWeight: true,
      packageWeightNote: DRAINED_SHARE_NOTE,
      flags: [],
    });
    const result = await observePrice({
      ingredientId: "ing-hermetisk-sopp",
      items: marked([ean]),
      ctx: {},
      retrievedAt: "2026-12-28T06:00:00.000Z",
      fetchById: noStoreProduct,
      fetchByEan: async () => [mushrooms],
    });
    if (!result.ok) throw new Error("forventet pris");
    expect(result.observation).toMatchObject({ nokPerKg: 86.78, weightSource: "drained_share" });
    const notes = priceAssumptionNotes(result.counted, {});
    expect(notes).toEqual([DRAINED_SHARE_NOTE]);
    const snapshot = {
      ...agentPriceSnapshot(
        result.observation,
        ean,
        storedPriceRationale("Vanlig hermetisk sopp.", notes),
        "arbeid",
      ),
      id: "6f1c1e4a-1d2b-4c3d-8e9f-0a1b2c3d4e61",
      createdAt: "2026-12-28T06:00:00.000Z",
      retractedAt: null,
      retractedReason: null,
    };
    expect(isSameAgentPriceFill(snapshot, ean, "Vanlig hermetisk sopp.")).toBe(true);
  });

  it("ferdig kraft prises etter hvor mye kraft terningene gir (#871)", async () => {
    const ean = "8585002445650";
    const cubes = { ...product(ean, 21.9, 80), name: "Grønnsaksbuljong Klar 4l Maggi" };
    const ctx = priceMassContext(
      { id: "ing-gronnsakskraft", canonicalName: "Grønnsakskraft" },
      { assumeWaterDensity: true },
    );
    // 21,90 / 4 = 5,475
    expect(toPriceCandidate([cubes], ctx)).toMatchObject({
      nokPerKg: 5.48,
      packageWeight: 4,
      packageUnit: "l",
      packageWeightNote: READY_STOCK_NOTE,
    });
    const observe = (item: KassalappProduct) =>
      observePrice({
        ingredientId: "ing-gronnsakskraft",
        items: marked([ean]),
        ctx,
        retrievedAt: "2026-12-28T06:00:00.000Z",
        fetchById: noStoreProduct,
        fetchByEan: async () => [item],
      });
    expect(await observe(cubes)).toMatchObject({
      ok: true,
      observation: { nokPerKg: 5.48 },
      notes: [READY_STOCK_NOTE],
    });
    // Bare tørrvekten er kjent: ingen pris, aldri prisen per kilo terning.
    expect((await observe({ ...cubes, name: "Grønnsaksbuljong 80g" })).ok).toBe(false);
  });

  it("anslått avrent vekt merkes med kilden og kjennes igjen ved underkjenning", async () => {
    const olives = {
      ...product("7000000000009", 30, 340),
      name: "Grønne oliven uten stein",
    } as KassalappProduct;
    const ctx = { allowDrainedFraction: true };
    const result = await observePrice({
      ingredientId: "ing-mvt-oliven",
      items: marked(["7000000000009"]),
      ctx,
      retrievedAt: "2026-12-10T13:00:00.000Z",
      fetchById: noStoreProduct,
      fetchByEan: async () => [olives],
    });
    if (!result.ok) throw new Error("forventet pris");
    expect(result.observation.weightSource).toBe("drained_estimated");
    const notes = priceAssumptionNotes(result.counted, ctx);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain("USDA");
    const stored = storedPriceRationale("Vanlige grønne oliven.", notes);
    const snapshot = {
      ...agentPriceSnapshot(result.observation, "7000000000009", stored, "arbeid"),
      id: "6f1c1e4a-1d2b-4c3d-8e9f-0a1b2c3d4e60",
      createdAt: "2026-12-10T13:00:00.000Z",
      retractedAt: null,
      retractedReason: null,
    };
    expect(isSameAgentPriceFill(snapshot, "7000000000009", "Vanlige grønne oliven.")).toBe(true);
    // Uten regelen er det ingen pris å lagre.
    const without = await observePrice({
      ingredientId: "ing-mvt-oliven",
      items: marked(["7000000000009"]),
      ctx: {},
      retrievedAt: "2026-12-10T13:00:00.000Z",
      fetchById: noStoreProduct,
      fetchByEan: async () => [olives],
    });
    expect(without.ok).toBe(false);
  });

  it("antakelsen gjelder bare priser regnet fra volum", () => {
    const ctx = { densityGramPerMl: 1, densityAssumed: true as const };
    const byWeight = { ...OBSERVATION_FOR_ASSUMPTION, basis: "weight" as const };
    expect(usesAssumedDensity([OBSERVATION_FOR_ASSUMPTION], ctx)).toBe(true);
    expect(usesAssumedDensity([byWeight], ctx)).toBe(false);
    expect(usesAssumedDensity([OBSERVATION_FOR_ASSUMPTION], { densityGramPerMl: 1 })).toBe(false);
  });

  it("antakelsen merkes også når bare en vare i «typisk spenn» er regnet fra volum", async () => {
    const ctx = { densityGramPerMl: 1, densityAssumed: true as const };
    const products: Record<string, KassalappProduct[]> = {
      "7000000000001": [product("7000000000001", 50, 100, "g")],
      "7000000000002": [product("7000000000002", 52, 100, "ml")],
      "7000000000003": [product("7000000000003", 51, 100, "g")],
    };
    const result = await observePrice({
      ingredientId: "ing-vaniljeekstrakt",
      items: marked(Object.keys(products)),
      ctx,
      retrievedAt: "2026-12-09T18:00:00.000Z",
      fetchById: noStoreProduct,
      fetchByEan: async (ean) => products[ean] ?? [],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.observation.basis).toBe("weight");
    expect(result.observation.bandSampleSize).toBe(3);
    expect(usesAssumedDensity(result.counted, ctx)).toBe(true);
    // Uten volumvaren i spennet er det ingen antakelse å merke.
    expect(usesAssumedDensity([result.counted[0]!], ctx)).toBe(false);
  });

  it("gjeldende pris viser hele oppslaget for DB-rader og hovedvaren for snapshotet", async () => {
    const result = await observe(["7038010000737", "7311041013663"]);
    if (!result.ok) throw new Error("forventet pris");
    const stored: IngredientPriceSnapshot = {
      ...agentPriceSnapshot(
        result.observation,
        "7038010000737,7311041013663",
        "Vanlig bulgur.",
        "agent-api",
      ),
      id: "00000000-0000-4000-8000-000000000001",
      createdAt: "2026-12-09T03:00:00.000Z",
      retractedAt: null,
      retractedReason: null,
    };
    expect(shown(stored, undefined, stored)).toMatchObject({
      nokPerKg: 36,
      eans: ["7038010000737", "7311041013663"],
      origin: "database",
    });
    expect(shown(result.observation, undefined)).toMatchObject({
      eans: ["7038010000737"],
      origin: "snapshot",
    });
    const observations = new Map([["ing-mvt-bulgur", stored]]);
    const snapshots = new Map([["ing-mvt-bulgur", stored]]);
    expect(ingredientIdsForBarcode("7311041013663", observations, snapshots)).toEqual([
      "ing-mvt-bulgur",
    ]);
    expect(ingredientIdsForBarcode("7000000000009", observations, snapshots)).toEqual([]);
  });
});

describe("prissøket mot Kassalapp (#637)", () => {
  const row = (name: string) => ({ name, ean: "7000000000001" }) as KassalappProduct;
  const run = (
    pages: Record<string, KassalappSearchPage | Error>,
    query: string,
    options: { category?: string; canSearchAgain?: boolean } = {},
  ) => {
    const calls: string[] = [];
    const result = searchPriceProducts({
      query,
      ...(options.category ? { category: options.category } : {}),
      canSearchAgain: () => options.canSearchAgain ?? true,
      search: async (text, category) => {
        const key = category ? `${text}|${category}` : text;
        calls.push(key);
        const page = pages[key];
        if (!page || page instanceof Error) throw page ?? new Error(`uventet søk: ${key}`);
        return page;
      },
    });
    return { calls, result };
  };

  it("kuttet søk utvides med varekategorien som heter det samme", async () => {
    const { calls, result } = run(
      {
        sukker: { products: [row("Gele u/sukker")], hasMore: true },
        "sukker|sukker": { products: [row("Sukker 1kg")], hasMore: false },
      },
      "sukker",
    );
    expect(await result).toEqual({
      products: [row("Gele u/sukker"), row("Sukker 1kg")],
      hasMore: true,
    });
    expect(calls).toEqual(["sukker", "sukker|sukker"]);
  });

  it("ett kall er nok når alt kom med, agenten valgte kategori, søket har tall eller kvoten er brukt", async () => {
    const all = { products: [row("Bulgur")], hasMore: false };
    const cut = { products: [row("Tomat")], hasMore: true };
    const cases = [
      run({ bulgur: all }, "bulgur"),
      run({ "tomat|grønnsaker": cut }, "tomat", { category: "grønnsaker" }),
      run({ "sukker 1kg": cut }, "sukker 1kg"),
      run({ tomat: cut }, "tomat", { canSearchAgain: false }),
    ];
    for (const { calls, result } of cases) {
      await result;
      expect(calls).toHaveLength(1);
    }
  });

  it("feiler bare det ekstra søket, gjelder det første; feiler det første, feiler søket", async () => {
    const cut = { products: [row("Tomat")], hasMore: true };
    expect(await run({ tomat: cut, "tomat|tomat": new Error("429") }, "tomat").result).toEqual(cut);
    await expect(run({ tomat: new Error("nett") }, "tomat").result).rejects.toThrow("nett");
  });

  it("søkegrensen sier hvor mange sekunder som gjenstår", () => {
    const limiter = createCallLimiter(2, 60_000);
    expect(limiter.take(0)).toBe(0);
    expect(limiter.take(10_000)).toBe(0);
    expect(limiter.take(15_500)).toBe(45); // 60 − 15,5 = 44,5 s, rundet opp
    expect(limiter.take(60_000)).toBe(0);
    expect(limiter.take(60_000)).toBe(10);
    expect(kassalappErrorMessage(new KassalappRateLimitError(17))).toContain("17 sekunder");
    expect(kassalappErrorMessage(new Error("nett"))).not.toContain("sekunder");
  });
});

describe("fersk mozzarella med og uten lake (#807)", () => {
  const EAN = "7038010072864";
  const row = (
    id: number,
    store: string | null,
    name: string,
    grams: number,
    price: number | null,
  ) =>
    ({
      id,
      name,
      ean: EAN,
      current_price: price,
      weight: grams,
      weight_unit: "g",
      store: store ? { name: store, code: "MENY_NO" } : null,
    }) as KassalappProduct;
  const inSearch = [
    row(1, "Meny", "Mozzarella Norsk 225g Tine", 225, 33.5),
    row(2, "SPAR", "Mozzarella Norsk 225g Tine", 225, 33.9),
    row(3, "Oda", "Norsk mozzarella 225 g", 130, 31.8),
    row(4, "Joker", "Mozzarella Norsk 225g Tine", 225, 35.9),
  ];
  // Kassalapps egen rad uten butikk og pris er ikke med i søket, bare i oppslaget på strekkoden. Der står
  // strekkoden bare øverst i svaret, ikke på radene (#810).
  const eanResponse = {
    data: {
      ean: EAN,
      products: [
        row(5, null, "Norsk Mozzarella (125g) 225g Inklusive Lake Tine", 225, null),
        ...inSearch,
      ].map(({ ean: _ean, ...withoutEan }) => withoutEan),
    },
  };
  const fetchByEan = (ean: string) =>
    productsByEan(ean, {
      apiToken: "test",
      fetchImpl: async () => new Response(JSON.stringify(eanResponse)),
    });
  const searches = [found("mozzarella", inSearch)];

  it("sier fra når butikkene oppgir klart ulik pakningsvekt", () => {
    const [candidate] = rankPriceCandidates(searches, {});
    expect(candidate).toMatchObject({
      nokPerKg: null,
      flags: ["ulik pakningsvekt i butikkene (130 g og 225 g)"],
    });
  });

  it("slår opp strekkoden, så kandidaten og fyllingen får samme kilopris", async () => {
    const source = { fetchByEan, takeCall: () => 0 };
    const [candidate] = await rankCompletedCandidates(searches, {}, source);
    // Butikken i midten av 31,80 / 33,50 / 33,90 / 35,90 er 33,50 kr. 33,50 / 0,125 kg = 268 kr/kg.
    expect(candidate).toMatchObject({
      nokPerKg: 268,
      drainedWeight: true,
      storesComplete: true,
      flags: [],
    });
    expect(candidate!.stores.map(({ store }) => store)).toEqual(["Meny", "SPAR", "Oda", "Joker"]);

    const filled = await observePrice({
      ingredientId: "ing-fersk-mozzarella",
      items: marked([EAN]),
      ctx: {},
      retrievedAt: "2026-12-26T17:00:00.000Z",
      fetchById: noStoreProduct,
      fetchByEan,
    });
    expect(filled).toMatchObject({
      ok: true,
      notes: [],
      observation: { nokPerKg: 268, weightSource: "drained", packageWeight: 125 },
    });
  });

  it("får med vekten uten lake også når søket bare ga butikker som er enige", async () => {
    // «norsk mozzarella tine» gir ikke Oda, så de tre andre er enige om 225 g, vekten med lake.
    const agreeing = [found("norsk mozzarella tine", [inSearch[0]!, inSearch[1]!, inSearch[3]!])];
    expect(rankPriceCandidates(agreeing, {})[0]).toMatchObject({
      drainedWeight: false,
      storesComplete: false,
    });
    const source = { fetchByEan, takeCall: () => 0 };
    const [candidate] = await rankCompletedCandidates(agreeing, {}, source);
    expect(candidate).toMatchObject({ nokPerKg: 268, drainedWeight: true, storesComplete: true });
    expect(candidate!.stores).toHaveLength(4);
  });

  it("viser varen slik søket ga den når kvoten er brukt opp eller oppslaget feiler", async () => {
    const attempts = [
      { fetchByEan, takeCall: () => 30 },
      { fetchByEan: () => Promise.reject(new Error("nede")), takeCall: () => 0 },
    ];
    for (const attempt of attempts) {
      const [candidate] = await rankCompletedCandidates(searches, {}, attempt);
      expect(candidate).toMatchObject({ nokPerKg: null, storesComplete: false });
    }
  });

  it("slår opp høyst fem varer med kilopris, og varen uten i tillegg", async () => {
    const others = Array.from({ length: 7 }, (_, index) => ({
      ...product(`703801000000${index}`, 30, 200),
      id: 100 + index,
    }));
    const asked: string[] = [];
    const candidates = await rankCompletedCandidates(
      [found("mozzarella", [...others, ...inSearch])],
      {},
      {
        fetchByEan: async (ean) => {
          asked.push(ean);
          return ean === EAN ? fetchByEan(ean) : others.filter((other) => other.ean === ean);
        },
        takeCall: () => 0,
      },
    );
    expect(asked).toHaveLength(6);
    expect(asked).toContain(EAN);
    expect(candidates.filter(({ storesComplete }) => storesComplete)).toHaveLength(6);
  });
});

describe("grossister og restsalg (#641)", () => {
  const SALT = "5701027004259";
  const salt = (id: number, code: string, name: string, price: number, day = "2027-01-01") =>
    storeProduct(id, code, name, SALT, "Salt Fint u/jod 1kg Jozo", price, 1000, day);
  const observeSalt = (products: KassalappProduct[]) =>
    observePrice({
      ingredientId: "ing-mvt-salt",
      items: marked([SALT]),
      ctx: {},
      retrievedAt: "2027-01-01T18:00:00.000Z",
      fetchById: noStoreProduct,
      fetchByEan: async () => products,
    });
  const joker = salt(1, "JOKER_NO", "Joker", 17.9);
  const meny = salt(2, "MENY_NO", "Meny", 16.9);
  const engros = salt(3, "ENGROSSNETT_NO", "Engrosnett", 24.1);
  const havaristen = salt(4, "HAVARISTEN", "Havaristen", 5);
  const holdbart = salt(7, "HOLDBART", "Holdbart", 6);

  it("velger en dagligvarepris når varen finnes der, både i søket og ved lagring", async () => {
    // Uten regelen ville nedre midt av 5 / 17,90 vært Havaristen.
    const offers: [KassalappProduct, ...KassalappProduct[]] = [joker, havaristen];
    expect(toPriceCandidate(offers, {}, "2027-01-01T18:00:00.000Z")).toMatchObject({
      nokPerKg: 17.9,
      store: "Joker",
      flags: [],
      stores: [
        { store: "Joker", storeType: "dagligvare", notCountedReason: null },
        { store: "Havaristen", storeType: "restsalg", notCountedReason: expect.any(String) },
      ],
    });
    // Nedre midt av 5 / 6 / 16,90 / 17,90 ville vært Holdbart. Av dagligvare alene er den Meny.
    const result = await observeSalt([holdbart, havaristen, joker, meny]);
    expect(result).toMatchObject({
      ok: true,
      observation: { nokPerKg: 16.9, store: "Meny", sourceStoreCount: 2 },
      notes: [expect.stringContaining("Holdbart (restsalg), Havaristen (restsalg)")],
    });
  });

  it("sier fra når bare grossisten har fersk pris", async () => {
    // Jozo salt med jod 1.1.2027: dagligvareprisene er over ett år gamle, og grossisten står igjen.
    const offers: [KassalappProduct, ...KassalappProduct[]] = [
      engros,
      salt(5, "MENY_NO", "Meny", 16.9, "2025-10-02"),
    ];
    expect(toPriceCandidate(offers, {}, "2027-01-01T18:00:00.000Z")).toMatchObject({
      nokPerKg: 24.1,
      store: "Engrosnett",
      flags: ["ingen fersk pris i dagligvare (prisen er fra grossist)"],
    });
    const result = await observeSalt(offers);
    expect(result).toMatchObject({ ok: true, observation: { nokPerKg: 24.1 } });
    if (result.ok) expect(result.notes.join(" ")).toContain("Ingen dagligvarebutikk har en fersk");
  });

  it("grunnen sier aldri at dagligvareprisen er fersk når den ikke er det", () => {
    // Som Maarud potetgull i Kassalapp: alle prisene er fra 2023.
    const offers: [KassalappProduct, ...KassalappProduct[]] = [
      salt(2, "HAVARISTEN", "Havaristen", 6, "2023-05-02"),
      salt(5, "MENY_NO", "Meny", 16.9, "2023-04-20"),
    ];
    const old = toPriceCandidate(offers, {}, "2025-01-01T18:00:00.000Z");
    expect(old).toMatchObject({ nokPerKg: 16.9, flags: ["gammel pris"] });
    expect(old.stores.map((s) => s.notCountedReason)).toEqual([
      "restsalg, og dagligvare går foran når varen har en like aktuell pris der",
      null,
    ]);
  });

  it("en dagligvarepris over 90 dager slår ikke en fersk pris fra restsalg", () => {
    // Som Kiddylicious 4x12g: Havaristen 18.11.2026 og Meny 8.9.2026.
    const offers: [KassalappProduct, ...KassalappProduct[]] = [
      salt(2, "HAVARISTEN", "Havaristen", 6, "2026-11-18"),
      salt(5, "MENY_NO", "Meny", 16.9, "2026-09-08"),
    ];
    const candidate = toPriceCandidate(offers, {}, "2027-01-01T18:00:00.000Z");
    expect(candidate).toMatchObject({
      nokPerKg: 6,
      flags: ["ingen fersk pris i dagligvare (prisen er fra restsalg)"],
    });
    expect(candidate.stores.map((s) => s.notCountedReason)).toEqual([
      null,
      "prisen er over 90 dager gammel, og en annen butikk har en nyere",
    ]);
  });

  it("en butikk vi ikke kjenner, styrer ikke prisen i det stille", () => {
    const unknown = salt(6, "NY_BUTIKK", "Ny butikk", 10);
    const at = "2027-01-01T18:00:00.000Z";
    expect(toPriceCandidate([unknown, joker], {}, at)).toMatchObject({ store: "Joker", flags: [] });
    expect(toPriceCandidate([unknown], {}, at).flags).toEqual([
      "ingen fersk pris i dagligvare (prisen er fra ukjent butikktype)",
    ]);
  });
});

describe("samme svar om pakningsstørrelsen i søk og lagring (#665)", () => {
  // Solegg 7039610005870 i Kassalapp: fire butikker skriver «6pk» uten størrelse, REMA 1000 har den i navnet.
  const EAN = "7039610005870";
  const egg = (id: number, code: string, store: string, name: string, price: number) => ({
    ...storeProduct(id, code, store, EAN, name, price, 1),
    weight: null,
    weight_unit: null,
  });
  const rows = [
    egg(1, "JOKER_NO", "Joker", "Solegg Frittgående M/L/XL 6pk Prior", 35.9),
    egg(2, "MENY_NO", "Meny", "Solegg Frittgående M/L/XL 6pk Prior", 29.3),
    egg(3, "REMA_1000", "REMA 1000", "SOLEGG M/L/XL 6STK FRITTGÅENDE", 27.9),
  ];
  const ctx = { gramPerPiece: 55 };
  const withoutRema = [found("egg frittgående prior", rows.slice(0, 2))];

  it("henter størrelsen fra butikken søket ikke fant", async () => {
    const source = { fetchByEan: async () => rows, takeCall: () => 0 };
    const [candidate] = await rankCompletedCandidates(withoutRema, ctx, source);
    // Midten av 27,90 / 29,30 / 35,90 er 29,30 kr. 6 × 55 g = 0,33 kg → 88,79 kr/kg.
    expect(candidate).toMatchObject({ nokPerKg: 88.79, store: "Meny", storesComplete: true });
  });

  it("tar forbehold når kvoten ikke rekker til oppslaget", async () => {
    const source = { fetchByEan: async () => rows, takeCall: () => 30 };
    const [candidate] = await rankCompletedCandidates(withoutRema, ctx, source);
    expect(candidate!.notConvertibleReason).toBe(
      `mangler pakningsstørrelse (${UNCHECKED_ROWS_CAVEAT})`,
    );
  });

  it("viser grunnen for hver butikk", () => {
    const corn = (id: number, name: string, grams: number | null) => ({
      ...storeProduct(id, "MENY_NO", `Butikk ${id}`, "3083681127621", name, 60, 1),
      weight: grams,
    });
    const candidate = toPriceCandidate(
      [corn(1, "Mais Crispy 3pk", null), corn(2, "Mais Crispy 3pk 450g", 450000)],
      {},
    );
    expect(candidate.stores.map(({ notCountedReason }) => notCountedReason)).toEqual([
      "mangler pakningsstørrelse",
      "pakningsstørrelsen i Kassalapp strider mot størrelsen i varenavnet",
    ]);
  });
});

describe("butikker og kilopriser som ikke stemmer (#642)", () => {
  const egg = (store: string, price: number, weight: number | null) =>
    ({
      name: "Egg Frittgående 18stk S/M First Price",
      ean: "7035620053573",
      current_price: price,
      weight,
      weight_unit: weight === null ? null : "piece",
      store: { name: store, code: "MENY_NO" },
    }) as KassalappProduct;
  const observeProducts = (
    ean: string,
    products: KassalappProduct[],
    ctx = {},
    itemForm: PriceItemForm = "edible",
  ) =>
    observePrice({
      ingredientId: "ing-mvt-egg",
      items: marked([ean], itemForm),
      ctx,
      retrievedAt: "2026-12-26T06:00:00.000Z",
      fetchById: noStoreProduct,
      fetchByEan: async () => products,
    });

  it("alle fire butikkene teller med for egg der én mangler størrelsen", async () => {
    // Butikken i midten av 39,90 / 59,90 / 61,40 / 64,90 er 59,90 kr. 18 × 55 g = 0,99 kg → 60,51 kr/kg.
    const result = await observeProducts(
      "7035620053573",
      [
        egg("KIWI", 39.9, null),
        egg("Meny", 61.4, 18),
        egg("SPAR", 59.9, 18),
        egg("Joker", 64.9, 18),
      ],
      { gramPerPiece: 55 },
    );
    expect(result).toMatchObject({
      ok: true,
      notes: [],
      observation: { nokPerKg: 60.51, store: "SPAR" },
    });
  });

  it("svaret sier hvor størrelsen kommer fra og hvilke butikker som falt ut", async () => {
    const ean = "3083681127621";
    const corn = (store: string, name: string, price: number, weight: number | null) =>
      ({ ...product(ean, price, weight ?? 0, "g", store), name, weight }) as KassalappProduct;
    const result = await observeProducts(ean, [
      corn("Meny", "Gourmetmais Crispy 3pk 450g", 66.9, 450000),
      corn("Coop", "Bonduelle Gourmetmais Crispy 3pk", 51.9, null),
      corn("Oda", "Gourmetmais 3pk 450g", 0, 450),
    ]);
    if (!result.ok) throw new Error("forventet pris");
    // 51,90 kr / 0,45 kg.
    expect(result.observation).toMatchObject({
      nokPerKg: 115.33,
      store: "Coop",
      weightSource: "other_store",
    });
    expect(result.notes).toHaveLength(1);
    expect(result.notes[0]).toContain("Meny (pakningsstørrelsen i Kassalapp strider");
    expect(describePriceObservation("Mais", result.observation, 1)).toContain("fra andre butikker");
  });

  it("merker en kilopris langt fra de andre treffene, og setter den sist", () => {
    const sugar = (n: number, name: string, price: number, weight: number, unit = "g") =>
      ({ ...product(`700000000001${n}`, price, weight, unit), name }) as KassalappProduct;
    const products = [
      sugar(0, "Sukker løst", 40, 1, "piece"), // 40 kr / 2 g = 20 000 kr/kg
      ...[1, 2, 3, 4, 5].map((n) => sugar(n, `Sukker ${n}`, 20 + n, 1000)),
      sugar(6, "Sukker Brunt", 50, 500), // 100 kr/kg: dyrere, men ikke uvanlig
    ];
    const ranked = rankPriceCandidates([found("sukker", products)], { gramPerPiece: 2 });
    expect(ranked.at(-1)).toMatchObject({ name: "Sukker løst", flags: ["uvanlig kilopris"] });
    expect(ranked.filter((candidate) => candidate.flags.length > 0)).toHaveLength(1);
    // Med for få treff vet vi ikke hva som er vanlig.
    const few = rankPriceCandidates([found("sukker", products.slice(0, 4))], { gramPerPiece: 2 });
    expect(few.every((candidate) => candidate.flags.length === 0)).toBe(true);
  });
});

describe("pris per spiselig kilo i agentenes prisoppslag (#645)", () => {
  // Fasit regnet for hånd: spiselig andel av egg er 88 % (Matvaretabellen), ett egg uten skall veier 55 g.
  const EGG_FRACTION = 0.88;
  const PRIOR = "7039610006945";
  const eggs = (store: string, price: number, weight: number, unit: "piece" | "g") => ({
    ...product(PRIOR, price, weight, unit, store),
    name: "Egg Frittgående M 18stk Prior",
  });
  const observeEggs = (products: KassalappProduct[], edibleFraction?: number) =>
    observePrice({
      ingredientId: "ing-mvt-egg",
      items: marked([PRIOR], "whole"),
      edibleFraction,
      ctx: { gramPerPiece: 55 },
      retrievedAt: "2026-12-26T07:00:00.000Z",
      fetchById: noStoreProduct,
      fetchByEan: async () => products,
    });

  it("retter hver butikkpris før butikken i midten velges", async () => {
    // A: 72 kr for 18 stk = 72 / 0,99 = 72,73 per spiselig kilo (rettes ikke).
    // B: 70 kr for 1,08 kg med skall = 64,81 i butikken, 64,81 / 0,88 = 73,65 per spiselig kilo.
    // C: 80 kr for 18 stk = 80,81. Midten er B på spiselig kilo, men A på butikkens kilopris.
    const result = await observeEggs(
      [eggs("A", 72, 18, "piece"), eggs("B", 70, 1080, "g"), eggs("C", 80, 18, "piece")],
      EGG_FRACTION,
    );
    if (!result.ok) throw new Error("forventet pris");
    expect(result.observation).toMatchObject({
      store: "B",
      nokPerKg: 64.81,
      basis: "weight",
      itemForm: "whole",
    });
    expect(shown(result.observation, EGG_FRACTION)).toMatchObject({
      lookupKey: "7039610006945:hel",
      edibleFraction: 0.88,
      nokPerEdibleKg: 73.65,
      edibleNote: null,
    });
    const summary = describePriceObservation("Egg", result.observation, EGG_FRACTION);
    expect(summary).toContain("73.65 kr per spiselig kilo");
    expect(summary).toContain("butikkpris 64.81 kr/kg, hel vare, 88 % spiselig");
  });

  it("en stykkpris rettes ikke", async () => {
    const result = await observeEggs([eggs("A", 59.9, 18, "piece")], EGG_FRACTION);
    if (!result.ok) throw new Error("forventet pris");
    // 59,90 / (18 × 0,055) = 60,51.
    expect(shown(result.observation, EGG_FRACTION)).toMatchObject({
      nokPerKg: 60.51,
      nokPerEdibleKg: 60.51,
    });
  });

  it("sier fra når spiselig andel mangler, og retter ikke", async () => {
    const result = await observeEggs([eggs("B", 70, 1080, "g")]);
    if (!result.ok) throw new Error("forventet pris");
    expect(result.notes.join(" ")).toContain("mangler spiselig andel");
    expect(shown(result.observation, undefined)).toMatchObject({
      nokPerEdibleKg: 64.81,
      edibleNote: expect.stringContaining("ikke rettet"),
    });
  });

  it("spennet sorteres på spiselig kilo, og hver ende lagres med sin egen vare", async () => {
    // Andel 50 %: hel til 40 = 80 spiselig, renset til 60 = 60, hel til 50 = 100.
    const products: Record<string, KassalappProduct[]> = {
      "7000000000101": [product("7000000000101", 40, 1000)],
      "7000000000102": [product("7000000000102", 60, 1000)],
      "7000000000103": [product("7000000000103", 50, 1000)],
    };
    const result = await observePrice({
      ingredientId: "ing-test",
      items: [
        { codes: ["7000000000101"], itemForm: "whole" },
        { codes: ["7000000000102"], itemForm: "edible" },
        { codes: ["7000000000103"], itemForm: "whole" },
      ],
      edibleFraction: 0.5,
      ctx: {},
      retrievedAt: "2026-12-26T07:00:00.000Z",
      fetchById: noStoreProduct,
      fetchByEan: async (ean) => products[ean] ?? [],
    });
    expect(result).toMatchObject({
      ok: true,
      observation: {
        nokPerKg: 40,
        itemForm: "whole",
        nokPerKgLow: 60,
        lowItemForm: "edible",
        nokPerKgHigh: 50,
        highItemForm: "whole",
        bandSampleSize: 3,
      },
    });
  });
});
