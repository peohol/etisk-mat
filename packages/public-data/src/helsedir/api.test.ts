import { describe, expect, it, vi } from "vitest";
import {
  fetchInnhold,
  readSubscriptionKey,
  MissingHelsedirKeyError,
  HELSEDIR_KEY_ENV,
} from "./api";

describe("readSubscriptionKey", () => {
  it("returnerer undefined når nøkkelen mangler eller er tom", () => {
    expect(readSubscriptionKey({})).toBeUndefined();
    expect(readSubscriptionKey({ [HELSEDIR_KEY_ENV]: "   " })).toBeUndefined();
  });
  it("returnerer (trimmet) nøkkel når den er satt", () => {
    expect(readSubscriptionKey({ [HELSEDIR_KEY_ENV]: " abc123 " })).toBe("abc123");
  });
});

describe("fetchInnhold (nøkkel-gated)", () => {
  it("kaster MissingHelsedirKeyError UTEN å gjøre et nettverkskall når nøkkelen mangler", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    await expect(fetchInnhold({ path: "innhold/noe", env: {}, fetchImpl })).rejects.toBeInstanceOf(
      MissingHelsedirKeyError,
    );
    expect(fetchImpl as unknown as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
  });

  it("setter Ocp-Apim-Subscription-Key + User-Agent og bygger riktig URL når nøkkelen finnes", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ id: "x", tittel: "Kostråd" }), { status: 200 }),
      ) as unknown as typeof fetch;

    const data = await fetchInnhold({
      path: "/innhold/kostrad",
      base: "https://api.helsedirektoratet.no/innhold",
      subscriptionKey: "hemmelig-nøkkel",
      fetchImpl,
    });
    expect(data).toEqual({ id: "x", tittel: "Kostråd" });

    const mock = fetchImpl as unknown as ReturnType<typeof vi.fn>;
    const [url, init] = mock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.helsedirektoratet.no/innhold/innhold/kostrad");
    const headers = init.headers as Record<string, string>;
    expect(headers["Ocp-Apim-Subscription-Key"]).toBe("hemmelig-nøkkel");
    expect(headers["User-Agent"]).toContain("etisk-mat");
  });

  it("kaster en forklarende feil med 401-hint ved ugyldig nøkkel", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response("denied", { status: 401, statusText: "Unauthorized" }),
      ) as unknown as typeof fetch;
    await expect(
      fetchInnhold({ path: "innhold/noe", subscriptionKey: "feil", fetchImpl }),
    ).rejects.toThrow(/401.*abonnementsnøkkel/s);
  });
});
