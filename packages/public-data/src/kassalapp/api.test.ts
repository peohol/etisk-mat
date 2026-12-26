import { describe, expect, it, vi } from "vitest";
import {
  searchProductPage,
  searchProducts,
  productById,
  productsByEan,
  currentPriceNok,
  readApiToken,
  KassalappRateLimitError,
  MissingKassalappKeyError,
  KassalappProduct,
  KASSALAPP_KEY_ENV,
} from "./api";

const SEARCH_RESPONSE = {
  data: [
    {
      id: 1,
      name: "TINE Lettmelk 1 l",
      ean: "7038010009457",
      current_price: 21.9,
      weight: 1,
      weight_unit: "l",
      store: { name: "Kiwi", code: "kiwi" },
    },
    // Ufullstendig oppføring (uten navn) skal hoppes over.
    { id: 2, current_price: 10 },
  ],
};

describe("readApiToken", () => {
  it("undefined når tom; trimmer ellers", () => {
    expect(readApiToken({})).toBeUndefined();
    expect(readApiToken({ [KASSALAPP_KEY_ENV]: "  " })).toBeUndefined();
    expect(readApiToken({ [KASSALAPP_KEY_ENV]: " tok " })).toBe("tok");
  });
});

describe("searchProducts (nøkkel-gated)", () => {
  it("kaster MissingKassalappKeyError UTEN nettverkskall når nøkkelen mangler", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    await expect(searchProducts("melk", { env: {}, fetchImpl })).rejects.toBeInstanceOf(
      MissingKassalappKeyError,
    );
    expect(fetchImpl as unknown as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
  });

  it("setter Bearer-token + User-Agent, treffer /products?search og parser (hopper over ufullstendige)", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify(SEARCH_RESPONSE), { status: 200 }),
      ) as unknown as typeof fetch;

    const products = await searchProducts("melk", { apiToken: "hemmelig", fetchImpl });
    expect(products).toHaveLength(1);
    expect(products[0]?.name).toBe("TINE Lettmelk 1 l");

    const mock = fetchImpl as unknown as ReturnType<typeof vi.fn>;
    const [url, init] = mock.mock.calls[0] as [string, RequestInit];
    expect(url.startsWith("https://kassal.app/api/v1/products?")).toBe(true);
    expect(new URL(url).searchParams.get("search")).toBe("melk");
    const headers = init.headers as Record<string, string>;
    expect(headers["Authorization"]).toBe("Bearer hemmelig");
    expect(headers["User-Agent"]).toContain("etisk-mat");
  });

  it("kaster forklarende feil med 401-hint ved ugyldig nøkkel", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response("denied", { status: 401, statusText: "Unauthorized" }),
      ) as unknown as typeof fetch;
    await expect(searchProducts("melk", { apiToken: "feil", fetchImpl })).rejects.toThrow(/401/);
  });
});

describe("searchProductPage (#637)", () => {
  const respond = (body: unknown, init: ResponseInit = { status: 200 }) =>
    vi.fn(async (_url: string) => new Response(JSON.stringify(body), init));

  it("ber om 100 brukbare treff, avgrenser på kategori og sier fra når det finnes flere", async () => {
    const fetchImpl = respond({
      ...SEARCH_RESPONSE,
      links: { next: "https://kassal.app/api/v1/products?page=2" },
    });
    const page = await searchProductPage("rød løk", {
      apiToken: "ok",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      category: "grønnsaker",
    });
    expect(page.hasMore).toBe(true);
    expect(page.products).toHaveLength(1);
    expect(Object.fromEntries(new URL(fetchImpl.mock.calls[0]![0]).searchParams)).toEqual({
      search: "rød løk",
      size: "100",
      exclude_without_ean: "1",
      price_min: "0.01",
      category: "grønnsaker",
    });
  });

  it("varer uten kode er bare med når kalleren ber om det (#639)", async () => {
    const fetchImpl = respond(SEARCH_RESPONSE);
    await searchProductPage("basilikum", {
      apiToken: "ok",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      includeWithoutCode: true,
    });
    expect(new URL(fetchImpl.mock.calls[0]![0]).searchParams.has("exclude_without_ean")).toBe(
      false,
    );
  });

  it("siste side har ingen flere treff, og uventet kategoriform forkaster ikke varen", async () => {
    const fetchImpl = respond({
      data: [{ name: "Løk", category: "Løk" }],
      links: { next: null },
    });
    const page = await searchProductPage("løk", {
      apiToken: "ok",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(page).toMatchObject({ hasMore: false, products: [{ name: "Løk", category: null }] });
  });

  it("429 gir ventetiden fra Kassalapp, ellers et helt minutt", async () => {
    const call = (headers: Record<string, string>) =>
      searchProductPage("løk", {
        apiToken: "ok",
        fetchImpl: respond({}, { status: 429, headers }) as unknown as typeof fetch,
      });
    await expect(call({ "Retry-After": "23" })).rejects.toMatchObject({ retryAfterSeconds: 23 });
    await expect(call({})).rejects.toBeInstanceOf(KassalappRateLimitError);
    await expect(call({})).rejects.toMatchObject({ retryAfterSeconds: 60 });
  });
});

describe("productsByEan – wrapper-svarformen { data: { products: [...] } } med objekt-pris", () => {
  it("plukker ut produktene fra products-arrayen og tåler current_price som objekt", async () => {
    const eanResponse = {
      data: {
        ean: "7038010009457",
        products: [
          {
            name: "TINE Lettmelk 1 l",
            current_price: { price: 21.9, date: "2026-06-14" },
            weight: 1,
            weight_unit: "l",
            store: { name: "Kiwi" },
          },
        ],
      },
    };
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify(eanResponse), { status: 200 }),
      ) as unknown as typeof fetch;

    const products = await productsByEan("7038010009457", { apiToken: "ok", fetchImpl });
    expect(products).toHaveLength(1);
    expect(currentPriceNok(products[0] as KassalappProduct)).toBe(21.9);
    // Radene i svaret har ikke strekkoden selv (#810).
    expect(products[0]!.ean).toBe("7038010009457");

    const mock = fetchImpl as unknown as ReturnType<typeof vi.fn>;
    const [url] = mock.mock.calls[0] as [string];
    expect(url).toBe("https://kassal.app/api/v1/products/ean/7038010009457");
  });
});

describe("productById", () => {
  it("henter butikkraden på id, og gir undefined når den ikke finnes (#639)", async () => {
    const answer = (body: object, status: number) =>
      vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
    const found = answer({ data: { id: 5103, name: "Kålrot pr stk", ean: "4747" } }, 200);
    const call = (fetchImpl: ReturnType<typeof answer>) =>
      productById(5103, { apiToken: "ok", fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(await call(found)).toMatchObject({ id: 5103, ean: "4747" });
    expect(found.mock.calls[0]![0]).toBe("https://kassal.app/api/v1/products/id/5103");
    expect(await call(answer({ message: "No query results" }, 404))).toBeUndefined();
    await expect(call(answer({}, 500))).rejects.toThrow("500");
  });
});

describe("currentPriceNok", () => {
  it("henter tallet uansett om current_price er tall eller { price }", () => {
    expect(currentPriceNok(KassalappProduct.parse({ name: "x", current_price: 12.5 }))).toBe(12.5);
    expect(
      currentPriceNok(KassalappProduct.parse({ name: "x", current_price: { price: 9.9 } })),
    ).toBe(9.9);
    expect(currentPriceNok(KassalappProduct.parse({ name: "x" }))).toBeUndefined();
  });
});
