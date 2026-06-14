import { describe, expect, it, vi } from "vitest";
import { searchProducts, readApiToken, MissingKassalappKeyError, KASSALAPP_KEY_ENV } from "./api";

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
    await expect(searchProducts("melk", { env: {}, fetchImpl })).rejects.toBeInstanceOf(MissingKassalappKeyError);
    expect(fetchImpl as unknown as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
  });

  it("setter Bearer-token + User-Agent, treffer /products?search og parser (hopper over ufullstendige)", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(SEARCH_RESPONSE), { status: 200 })) as unknown as typeof fetch;

    const products = await searchProducts("melk", { apiToken: "hemmelig", fetchImpl });
    expect(products).toHaveLength(1);
    expect(products[0]?.name).toBe("TINE Lettmelk 1 l");

    const mock = fetchImpl as unknown as ReturnType<typeof vi.fn>;
    const [url, init] = mock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://kassal.app/api/v1/products?search=melk");
    const headers = init.headers as Record<string, string>;
    expect(headers["Authorization"]).toBe("Bearer hemmelig");
    expect(headers["User-Agent"]).toContain("etisk-mat");
  });

  it("kaster forklarende feil med 401-hint ved ugyldig nøkkel", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response("denied", { status: 401, statusText: "Unauthorized" })) as unknown as typeof fetch;
    await expect(searchProducts("melk", { apiToken: "feil", fetchImpl })).rejects.toThrow(/401/);
  });
});
