import { describe, expect, it } from "vitest";
import type { IngredientPriceSnapshot } from "@etisk-mat/domain";
import type { KassalappProduct } from "@etisk-mat/public-data";
import {
  agentPriceSnapshot,
  isSameAgentPriceFill,
  observeFromEans,
  priceWriteBlocker,
  toPriceCandidate,
} from "./price-fill-core";

function product(
  ean: string,
  price: number,
  weight: number,
  unit = "g",
  store = "Meny",
): KassalappProduct {
  return {
    name: `Vare ${ean}`,
    ean,
    current_price: price,
    weight,
    weight_unit: unit,
    store: { name: store },
  } as KassalappProduct;
}

const CATALOGUE: Record<string, KassalappProduct[]> = {
  "7038010000737": [
    product("7038010000737", 40, 1000),
    product("7038010000737", 36, 1000, "g", "Rema"),
  ],
  "7311041013663": [product("7311041013663", 30, 500)],
  "7000000000001": [product("7000000000001", 25, 1, "l")],
};

const observe = (eans: string[], ctx = {}) =>
  observeFromEans({
    ingredientId: "ing-mvt-bulgur",
    eans,
    ctx,
    retrievedAt: "2026-12-09T03:00:00.000Z",
    fetchByEan: async (ean) => CATALOGUE[ean] ?? [],
  });

describe("prisversjon fra agentens strekkoder", () => {
  it("hovedvaren gir butikken i midten (nedre median), ikke en enkelt utsalgsbutikk", async () => {
    const result = await observe(["7038010000737"]);
    expect(result).toMatchObject({ ok: true, observation: { nokPerKg: 36, store: "Rema" } });
    if (result.ok) expect(result.observation.nokPerKgLow).toBeUndefined();
    const withOutlet = await observeFromEans({
      ingredientId: "ing-mvt-bulgur",
      eans: ["7038010000737"],
      ctx: {},
      retrievedAt: "2026-12-09T03:00:00.000Z",
      fetchByEan: async () => [
        product("7038010000737", 10, 1000, "g", "Utsalg"),
        product("7038010000737", 36, 1000, "g", "Rema"),
        product("7038010000737", 40, 1000, "g", "Meny"),
      ],
    });
    expect(withOutlet).toMatchObject({ ok: true, observation: { nokPerKg: 36, store: "Rema" } });
  });

  it("sammenlignbare varer gir typisk spenn rundt hovedtallet", async () => {
    const result = await observe(["7038010000737", "7311041013663"]);
    expect(result).toMatchObject({
      ok: true,
      observation: { nokPerKg: 36, nokPerKgLow: 36, nokPerKgHigh: 60, bandSampleSize: 2 },
    });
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
    const result = await observeFromEans({
      ingredientId: "x",
      eans: ["7038010000737"],
      ctx: {},
      retrievedAt: "2026-12-09T03:00:00.000Z",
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
      { ...product("7038010000737", 40, 500), name: "Økologisk bulgur 500g" } as KassalappProduct,
      {},
    );
    expect(candidate).toMatchObject({ nokPerKg: 80, notConvertibleReason: null });
    expect(candidate.flags).toContain("økologisk");
    const noWeight = toPriceCandidate(
      { name: "Bulgur", current_price: 30 } as KassalappProduct,
      {},
    );
    expect(noWeight).toMatchObject({
      nokPerKg: null,
      notConvertibleReason: "mangler pakningsstørrelse",
    });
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

describe("hvem agenten kan skrive over", () => {
  it("fill_gap bare uten Kassalapp-pris, update_price bare med", () => {
    expect(priceWriteBlocker("fill", null)).toBeNull();
    expect(priceWriteBlocker("fill", "seed")).toMatchObject({ code: "already_covered" });
    expect(priceWriteBlocker("fill", "db")).toMatchObject({ code: "already_covered" });
    expect(priceWriteBlocker("update", "db")).toBeNull();
    expect(priceWriteBlocker("update", "seed")).toBeNull();
    // Bare redaktør-pris (ingen Kassalapp-pris): agenten får ikke legge seg over den.
    expect(priceWriteBlocker("update", null)).toMatchObject({ code: "ineligible" });
  });
});
