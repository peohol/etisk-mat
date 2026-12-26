import { describe, expect, it } from "vitest";
import { PRICE_LOOKUP_MAX_CODES, type AgentTask } from "@etisk-mat/domain";
import { dispatch } from "./dispatch";
import { NUTRITION_UNAVAILABLE } from "./actions";
import { fakePorts, TASK } from "./testPorts";
import type { EnqueueInput, GapPort } from "./ports";
import {
  PRICE_GAP_OPTIONS_NOTE,
  PRICE_LOOKUP_KEY_RULE,
  PRICE_SEARCH_MAX_TERMS,
  priceSearchTerms,
  pricesToRenew,
  type IngredientCurrentPrice,
  type PricePort,
} from "./priceActions";

const FETA_PRICE: IngredientCurrentPrice = {
  nokPerKg: 120,
  nokPerKgLow: 110,
  nokPerKgHigh: 140,
  bandSampleSize: 3,
  productName: "Fetaost 200g",
  store: "Meny",
  eans: ["7038010000737", "73110410"],
  lookupKey: "7038010000737:renset,73110410:renset",
  edibleFraction: 1,
  nokPerEdibleKg: 120,
  ageNote: null,
  edibleNote: null,
  packageWeight: 200,
  packageUnit: "g",
  weightSource: "field",
  priceDate: "2026-12-08T08:00:00.000Z",
  storeCount: 4,
  retrievedAt: "2026-12-09T08:00:00.000Z",
  searchTerm: "fetaost",
  origin: "database",
};

const KUNNSKAP = "nokkel-kunnskap-000000000";
const LESER = "nokkel-les-0000000000000";
const KONTROLL = "nokkel-kontroll-00000000";
const TOKEN = "5d2f0c1a-7b3e-4f6a-9c8d-1e2f3a4b5c6d";

const FILL_TASK: AgentTask = {
  ...TASK,
  subjectId: "ing-bulgur",
  subjectDetail: "price",
  status: "claimed",
  claimToken: TOKEN,
  claimedBy: "k-kun",
  result: null,
  completedAt: null,
};

const UPDATE_REVIEW: AgentTask = {
  ...FILL_TASK,
  id: "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  kind: "quality_check",
  claimedBy: "k-kon",
  payload: { lookupKey: "7038010000737:renset", rationale: "Vanlig hverdagsbulgur.", update: true },
};

function pricePorts(activeTasks: AgentTask[] = []) {
  const base = fakePorts();
  const fills: Array<Parameters<GapPort["fillGap"]>[0]> = [];
  const reverts: Array<Parameters<GapPort["revertFill"]>[0]> = [];
  const enqueued: EnqueueInput[] = [];
  const stored: Array<Parameters<PricePort["storeNewVersion"]>[0]> = [];
  const ports = {
    ...base.ports,
    gaps: {
      listOpenGaps: async () => [
        {
          ingredientId: "ing-bulgur",
          slug: "bulgur",
          name: "Bulgur",
          category: "grain",
          dimension: "price" as const,
        },
      ],
      fillGap: async (input: Parameters<GapPort["fillGap"]>[0]) => {
        fills.push(input);
        return { ok: true as const, stored: 1, summary: "Pris for «Bulgur»: 40 kr/kg" };
      },
      revertFill: (async (input) => {
        reverts.push(input);
        return { ok: true as const };
      }) as GapPort["revertFill"],
    },
    prices: {
      findIngredient: async (key) =>
        key === "bulgur" || key === "ing-bulgur"
          ? { id: "ing-bulgur", slug: "bulgur", name: "Bulgur" }
          : null,
      searchCandidates: async ({ ingredient, queries, category }) =>
        ingredient === "bulgur"
          ? {
              ok: true as const,
              ingredient: { id: "ing-bulgur", slug: "bulgur", name: "Bulgur" },
              candidates: [],
              productsFound: category ? 0 : 3,
              searches: queries.map((query) => ({
                query,
                productsFound: category ? 0 : 3,
                moreInKassalapp: !category,
              })),
              skippedQueries: [],
            }
          : { ok: false as const, code: "not_found" as const, message: "Fant ikke ingrediensen." },
      storeNewVersion: async (input) => {
        stored.push(input);
        return { ok: true as const, stored: 1, summary: "ny versjon" };
      },
      listCurrentPrices: async () => [
        { ingredient: { id: "ing-feta", slug: "feta", name: "Feta" }, price: FETA_PRICE },
      ],
      currentPrice: async ({ slug }) => (slug === "feta" ? FETA_PRICE : null),
      ingredientKeysForBarcode: async (ean) =>
        new Set(FETA_PRICE.eans.includes(ean) ? ["feta"] : []),
    } satisfies PricePort,
    queue: {
      ...base.ports.queue,
      get: async (id: string) => [FILL_TASK, UPDATE_REVIEW].find((task) => task.id === id) ?? null,
      list: async () => activeTasks,
      heartbeat: async () => ({ ok: true as const, value: FILL_TASK }),
      complete: async () => ({
        ok: true as const,
        value: { alreadyRecorded: false, task: FILL_TASK },
      }),
      enqueue: async (input: EnqueueInput) => {
        enqueued.push(input);
        return { created: true, task: { ...TASK, id: "c0ffee00-0000-4000-8000-000000000000" } };
      },
    },
  };
  return { ports, fills, reverts, enqueued, stored };
}

describe("søkeordene prissøket bruker når agenten ikke oppgir noe (#638)", () => {
  it("navnet først, så ordet forrige pris ble funnet med, synonymer og søkeord, uten gjentakelser", () => {
    expect(
      priceSearchTerms({
        name: "Kajennepepper",
        priceTerm: "cayennepepper malt",
        synonyms: ["cayennepepper", "kajennepepper"],
        searchTerms: ["Cayennepepper", "chili malt"],
      }),
    ).toEqual(["Kajennepepper", "cayennepepper malt", "cayennepepper", "chili malt"]);
  });

  it("søker på synonymer og søkeord, men bare synonymene er andre navn på ingrediensen", async () => {
    const { ports } = pricePorts();
    const bulgur = { id: "ing-bulgur", slug: "bulgur", canonicalName: "Bulgur" };
    const withNames = {
      ...ports,
      content: {
        ...ports.content,
        listIngredients: async () => [bulgur] as never,
        listAliases: async () => [{ ingredientId: "ing-bulgur", alias: "knust hvete" }],
      },
      ingredientNames: {
        listSearchTerms: async () => [
          { ingredientId: "ing-bulgur", term: "bulgur grov" },
          { ingredientId: "ing-annen", term: "noe annet" },
        ],
      },
    };
    const run = (action: string, input: object) => dispatch(withNames, KUNNSKAP, { action, input });
    expect(await run("price_candidates", { ingredient: "bulgur" })).toMatchObject({
      data: { searches: [{ query: "Bulgur" }, { query: "knust hvete" }, { query: "bulgur grov" }] },
    });
    expect(await run("get_ingredient", { ingredient: "bulgur" })).toMatchObject({
      data: { aliases: ["knust hvete"], searchTerms: ["bulgur grov"] },
    });
    // Synonymet finner ingrediensen i vanlig søk, søkeordet gjør det ikke.
    expect(JSON.stringify(await run("search", { query: "knust hvete" }))).toContain("ing-bulgur");
    expect(JSON.stringify(await run("search", { query: "bulgur grov" }))).not.toContain(
      "ing-bulgur",
    );
  });

  it("ord utover grensen per kall meldes i svaret", async () => {
    const { ports } = pricePorts();
    const extra = Array.from({ length: PRICE_SEARCH_MAX_TERMS }, (_, n) => `ord ${n}`);
    ports.content = {
      ...ports.content,
      listIngredients: async () => [{ id: "ing-bulgur", slug: "bulgur" }] as never,
      listAliases: async () => extra.map((alias) => ({ ingredientId: "ing-bulgur", alias })),
    };
    const result = await dispatch(ports, KUNNSKAP, {
      action: "price_candidates",
      input: { ingredient: "bulgur" },
    });
    expect(result).toMatchObject({
      ok: true,
      data: { note: expect.stringContaining(`Det ble ikke søkt på «${extra.at(-1)}»`) },
    });
    const { searches } = (result as { data: { searches: unknown[] } }).data;
    expect(searches).toHaveLength(PRICE_SEARCH_MAX_TERMS);
  });

  it("søkeordet følger med til lagringen og kontrollen, men bare for pris", async () => {
    const { ports, fills, stored, enqueued } = pricePorts();
    await dispatch(ports, KUNNSKAP, {
      action: "fill_gap",
      input: {
        taskId: FILL_TASK.id,
        claimToken: TOKEN,
        lookupKey: "7038010000737:renset",
        rationale: "Vanlig hverdagsbulgur.",
        searchTerm: "bulgur 500g",
      },
    });
    expect(fills[0]).toMatchObject({ searchTerm: "bulgur 500g" });
    await dispatch(ports, KUNNSKAP, {
      action: "update_price",
      input: {
        ingredient: "bulgur",
        lookupKey: "7038010000737:renset",
        rationale: "Vanlig hverdagsbulgur.",
        searchTerm: "bulgur 500g",
      },
    });
    expect(stored[0]).toMatchObject({ searchTerm: "bulgur 500g" });
    expect(enqueued.map((task) => task.payload.searchTerm)).toEqual(["bulgur 500g", "bulgur 500g"]);

    ports.queue.get = async () => ({ ...FILL_TASK, subjectDetail: "environment" });
    expect(
      await dispatch(ports, KUNNSKAP, {
        action: "fill_gap",
        input: {
          taskId: FILL_TASK.id,
          claimToken: TOKEN,
          lookupKey: "Oats",
          rationale: "Vanlig hverdagsbulgur.",
          searchTerm: "bulgur",
        },
      }),
    ).toMatchObject({ code: "invalid_input" });
  });
});

describe("priser som bør fornyes (#640)", () => {
  const now = new Date("2026-12-26T12:00:00.000Z");
  const row = (slug: string, price: Partial<IngredientCurrentPrice>) => ({
    ingredient: { id: `ing-${slug}`, slug, name: slug },
    price: { ...FETA_PRICE, ...price },
  });

  it("gammel, uten dato og fra den eldre metoden, eldste først; en fersk pris er ikke med", () => {
    const listed = pricesToRenew(
      [
        row("fersk", { priceDate: "2026-12-25T08:00:00.000Z" }),
        // Akkurat 90 døgn gammel er ikke eldre enn 90.
        row("grense", { priceDate: "2026-09-27T12:00:00.000Z" }),
        // 26.12.2026 minus 24.8.2026 er 124 dager.
        row("gammel", { priceDate: "2026-08-24T12:00:00.000Z" }),
        row("uten-dato", { priceDate: null, retrievedAt: "2026-12-16T12:00:00.000Z" }),
        row("reserve", {
          priceDate: null,
          retrievedAt: "2026-06-29T12:00:00.000Z",
          origin: "snapshot",
        }),
        // Basilikum: 3.8.2023 til 26.12.2026 er 3 × 365 + 1 (skuddår) + 145 = 1241 døgn.
        row("for-gammel", { priceDate: "2023-08-03T12:00:00.000Z" }),
      ],
      { olderThanDays: 90, now },
    );
    expect(listed.map((p) => [p.ingredient.slug, p.ageDays, p.reasons])).toEqual([
      ["for-gammel", 1241, ["expired", "old_price"]],
      ["reserve", 180, ["old_price", "old_method"]],
      ["gammel", 124, ["old_price"]],
      ["uten-dato", 10, ["unknown_date"]],
    ]);
  });

  it("handlingen svarer med antall, og sier fra når prisene ikke kan leses", async () => {
    const { ports } = pricePorts();
    const list = (input: object = {}) =>
      dispatch(ports, LESER, { action: "list_prices_to_renew", input });
    expect(await list({ olderThanDays: 3650 })).toMatchObject({
      ok: true,
      data: { pricesTotal: 1, toRenewTotal: 0, prices: [] },
    });
    ports.prices.listCurrentPrices = async () => {
      throw new Error("nede");
    };
    expect(await list()).toMatchObject({ code: "unavailable" });
  });
});

describe("prisoppslag (lookupKey)", () => {
  it("regelen i feilmeldinger og veiledning er bygd fra grensene, ikke skrevet inn for hånd", () => {
    expect(PRICE_LOOKUP_KEY_RULE).toContain(`1–${PRICE_LOOKUP_MAX_CODES} ulike strekkoder`);
    expect(PRICE_LOOKUP_KEY_RULE).toContain("8–14 sifre");
    expect(PRICE_LOOKUP_KEY_RULE).toContain("«:hel» eller «:renset»");
    expect(PRICE_GAP_OPTIONS_NOTE.howTo).toContain("7038010000737:renset");
    expect(PRICE_GAP_OPTIONS_NOTE.howTo).toContain(`opptil ${PRICE_LOOKUP_MAX_CODES - 1}`);
  });
});

describe("pris i agentflyten", () => {
  it("list_gaps viser pris som fyllbar, og gap_options forklarer hvordan", async () => {
    const { ports } = pricePorts();
    const listed = await dispatch(ports, LESER, { action: "list_gaps" });
    expect(listed).toMatchObject({
      ok: true,
      data: { gaps: [{ dimension: "price", agentCanFill: true }] },
    });
    const options = await dispatch(ports, LESER, {
      action: "gap_options",
      input: { dimension: "price" },
    });
    expect(options).toMatchObject({ ok: true, data: { options: [] } });
    expect((options as { data: { howTo: string } }).data.howTo).toContain("price_candidates");
  });

  it("price_candidates søker via prisporten og videreformidler avvisninger (ikke for leser)", async () => {
    const { ports } = pricePorts();
    expect(
      await dispatch(ports, LESER, {
        action: "price_candidates",
        input: { ingredient: "bulgur", query: "bulgur" },
      }),
    ).toMatchObject({ code: "forbidden" });
    expect(
      await dispatch(ports, KUNNSKAP, {
        action: "price_candidates",
        input: { ingredient: "bulgur", query: "bulgur" },
      }),
    ).toMatchObject({
      ok: true,
      data: {
        ingredient: { id: "ing-bulgur" },
        searches: [{ query: "bulgur", productsFound: 3, moreInKassalapp: true }],
        category: null,
        productsFound: 3,
        moreInKassalapp: true,
        note: expect.stringContaining("Viser 0 av 3 varer"),
      },
    });
    expect(
      await dispatch(ports, KUNNSKAP, {
        action: "price_candidates",
        input: { ingredient: "bulgur", query: "bulgur", category: "bulgur" },
      }),
    ).toMatchObject({ ok: true, data: { category: "bulgur", moreInKassalapp: false, note: null } });
    expect(
      await dispatch(ports, KUNNSKAP, {
        action: "price_candidates",
        input: { ingredient: "finnes-ikke", query: "x y" },
      }),
    ).toMatchObject({ ok: false, code: "not_found" });
  });

  it("uten prisport svarer price_candidates unavailable", async () => {
    const { ports } = fakePorts();
    expect(
      await dispatch(ports, KUNNSKAP, {
        action: "price_candidates",
        input: { ingredient: "bulgur", query: "bulgur" },
      }),
    ).toMatchObject({ code: "unavailable" });
  });

  it("fill_gap for pris krever strekkoder, ikke tall", async () => {
    const { ports, fills } = pricePorts();
    const bad = await dispatch(ports, KUNNSKAP, {
      action: "fill_gap",
      input: {
        taskId: FILL_TASK.id,
        claimToken: TOKEN,
        lookupKey: "39.90",
        rationale: "Prisen jeg så i butikken.",
      },
    });
    expect(bad).toMatchObject({
      ok: false,
      code: "invalid_lookup",
      message: PRICE_LOOKUP_KEY_RULE,
    });
    // Strekkode uten merke: agenten må ta stilling til om varen er hel eller renset (#645).
    expect(
      await dispatch(ports, KUNNSKAP, {
        action: "fill_gap",
        input: {
          taskId: FILL_TASK.id,
          claimToken: TOKEN,
          lookupKey: "7038010000737",
          rationale: "Vanlig hverdagsbulgur.",
        },
      }),
    ).toMatchObject({ code: "invalid_lookup", message: PRICE_LOOKUP_KEY_RULE });
    expect(fills).toHaveLength(0);
  });

  it("get_ingredient viser gjeldende pris, og null når ingrediensen mangler pris", async () => {
    const { ports } = pricePorts();
    const feta = await dispatch(ports, LESER, {
      action: "get_ingredient",
      input: { ingredient: "feta" },
    });
    expect(feta).toMatchObject({ ok: true, data: { price: FETA_PRICE } });
    const oats = await dispatch(ports, LESER, {
      action: "get_ingredient",
      input: { ingredient: "havregryn" },
    });
    expect(oats).toMatchObject({ ok: true, data: { price: null } });
  });

  it("get_ingredient viser lagrede næringstall, og null uten næringsoppslag eller ved feil", async () => {
    const { ports } = pricePorts();
    const nutrition = {
      origin: "matvaretabellen_rad" as const,
      source: "Matvaretabellen: «Feta» (matvarekode 01.100)",
      foodId: "01.100",
      lenderId: null,
      match: "same_food" as const,
      confidence: 0.85,
      values: [{ claim: "Energi (kcal): 264", value: 264, unit: "kcal", basis: "per_100g" }],
    };
    const withNutrition = {
      ...ports,
      gaps: {
        ...ports.gaps,
        currentNutrition: async ({ slug }: { id: string; slug: string }) =>
          slug === "feta" ? nutrition : null,
      },
    };
    expect(
      await dispatch(withNutrition, LESER, {
        action: "get_ingredient",
        input: { ingredient: "feta" },
      }),
    ).toMatchObject({ ok: true, data: { nutrition } });
    expect(
      await dispatch(ports, LESER, { action: "get_ingredient", input: { ingredient: "feta" } }),
    ).toMatchObject({ ok: true, data: { nutrition: null } });
    const failing = {
      ...ports,
      gaps: {
        ...ports.gaps,
        currentNutrition: async () => {
          throw new Error("nede");
        },
      },
    };
    expect(
      await dispatch(failing, LESER, { action: "get_ingredient", input: { ingredient: "feta" } }),
    ).toMatchObject({ ok: true, data: { nutrition: NUTRITION_UNAVAILABLE } });
  });

  it("get_ingredient tåler at prisoppslaget feiler", async () => {
    const { ports } = pricePorts();
    const failing = {
      ...ports,
      prices: {
        ...ports.prices,
        currentPrice: async () => {
          throw new Error("nede");
        },
      },
    };
    const result = await dispatch(failing, LESER, {
      action: "get_ingredient",
      input: { ingredient: "feta" },
    });
    expect(result).toMatchObject({ ok: true, data: { price: null } });
  });

  it("search finner ingrediensen på strekkoden til en vare prisen bygger på", async () => {
    const { ports } = pricePorts();
    const hit = await dispatch(ports, LESER, {
      action: "search",
      input: { query: "73110410", type: "ingredient" },
    });
    expect(hit).toMatchObject({ ok: true, data: { ingredients: [{ slug: "feta" }] } });
    const miss = await dispatch(ports, LESER, {
      action: "search",
      input: { query: "7000000000000", type: "ingredient" },
    });
    expect(miss).toMatchObject({ ok: true, data: { ingredients: [] } });
  });

  it("fill_gap for pris lagrer via hull-porten og bestiller kontroll", async () => {
    const { ports, fills, enqueued } = pricePorts();
    const result = await dispatch(ports, KUNNSKAP, {
      action: "fill_gap",
      input: {
        taskId: FILL_TASK.id,
        claimToken: TOKEN,
        lookupKey: "7038010000737:renset,7311041013663:renset",
        rationale: "Vanlig hverdagsbulgur, pluss ett sammenlignbart merke.",
      },
    });
    expect(result).toMatchObject({ ok: true, data: { stored: 1, completed: true } });
    expect(fills[0]).toMatchObject({
      dimension: "price",
      lookupKey: "7038010000737:renset,7311041013663:renset",
    });
    expect(enqueued.map((task) => [task.kind, task.subjectDetail])).toEqual([
      ["quality_check", "price"],
    ]);
  });

  it("update_price legger inn ny versjon med kallerens navn og bestiller kontroll (ikke for leser)", async () => {
    const { ports, stored, enqueued } = pricePorts();
    const input = {
      ingredient: "bulgur",
      lookupKey: "7038010000737:renset",
      rationale: "Forrige vare er utgått; dette er vanlig hverdagsbulgur.",
    };
    expect(await dispatch(ports, LESER, { action: "update_price", input })).toMatchObject({
      code: "forbidden",
    });
    const result = await dispatch(ports, KUNNSKAP, { action: "update_price", input });
    expect(result).toMatchObject({ ok: true, data: { stored: 1 } });
    expect(stored[0]).toMatchObject({
      ingredientId: "ing-bulgur",
      createdBy: "tråd A",
      lookupKey: "7038010000737:renset",
    });
    expect(enqueued[0]).toMatchObject({
      kind: "quality_check",
      subjectId: "ing-bulgur",
      subjectDetail: "price",
      payload: {
        update: true,
        lookupKey: "7038010000737:renset",
        summary: expect.any(String),
      },
    });
  });

  it("update_price avvises mens forrige prisendring venter på kontroll", async () => {
    const pending: AgentTask = { ...UPDATE_REVIEW, status: "pending", claimedBy: null };
    const { ports, stored, enqueued } = pricePorts([pending]);
    const result = await dispatch(ports, KUNNSKAP, {
      action: "update_price",
      input: {
        ingredient: "bulgur",
        lookupKey: "7311041013663:renset",
        rationale: "Enda en ny vare før kontrollen er ferdig.",
      },
    });
    expect(result).toMatchObject({ ok: false, code: "review_pending" });
    expect(stored).toHaveLength(0);
    expect(enqueued).toHaveLength(0);
  });

  it("fill_gap sender nøkkelens navn videre til lagringen", async () => {
    const { ports, fills } = pricePorts();
    await dispatch(ports, KUNNSKAP, {
      action: "fill_gap",
      input: {
        taskId: FILL_TASK.id,
        claimToken: TOKEN,
        lookupKey: "7038010000737:renset",
        rationale: "Vanlig hverdagsbulgur fra Kassalapp.",
      },
    });
    expect(fills[0]).toMatchObject({ filledBy: "tråd A" });
  });

  it("underkjent prisoppdatering trekkes tilbake uten å legge et nytt hull i køen", async () => {
    const { ports, reverts, enqueued } = pricePorts();
    const result = await dispatch(ports, KONTROLL, {
      action: "review_fill",
      input: {
        taskId: UPDATE_REVIEW.id,
        claimToken: TOKEN,
        verdict: "reject",
        reason: "Feil vare: dette er fullkornsbulgur i småpakning.",
      },
    });
    expect(result).toMatchObject({ ok: true, data: { verdict: "reject", requeuedTaskId: null } });
    expect(reverts[0]).toMatchObject({ dimension: "price", lookupKey: "7038010000737:renset" });
    expect(enqueued).toHaveLength(0);
  });
});
