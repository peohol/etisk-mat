import { describe, expect, it, vi } from "vitest";
import { buildPriceIndexQuery, fetchPriceIndex } from "./api";
import { SSB_PRICE_GROUP_CODES } from "./ingredientGroups";

/** Et minimalt, gyldig JSON-stat2-svar (1 gruppe × 1 statistikkvariabel × 1 måned). */
const MINI_RESPONSE = {
  version: "2.0",
  class: "dataset",
  label: "14700: Konsumprisindeks",
  updated: "2026-06-10T06:00:00Z",
  role: { time: ["Tid"], metric: ["ContentsCode"] },
  id: ["VareTjenesteGrp", "ContentsCode", "Tid"],
  size: [1, 1, 1],
  dimension: {
    VareTjenesteGrp: { category: { index: { "01.1.2": 0 }, label: { "01.1.2": "Kjøtt (IV)" } } },
    ContentsCode: { category: { index: { KpiIndMnd: 0 }, label: { KpiIndMnd: "Indeks" } } },
    Tid: { category: { index: { "2026M05": 0 }, label: { "2026M05": "2026M05" } } },
  },
  value: [102.2],
};

const respondWith = (response: Response) =>
  vi.fn<typeof fetch>().mockResolvedValue(response);

describe("buildPriceIndexQuery", () => {
  it("spør om indeksen for de koblede gruppene, og nok måneder til priser på tre år", () => {
    const [groups, content, time] = buildPriceIndexQuery().query;
    expect(groups?.selection.values).toEqual([...SSB_PRICE_GROUP_CODES]);
    expect(content?.selection.values).toEqual(["KpiIndMnd"]);
    expect(time?.selection.filter).toBe("top");
    // En tre år gammel pris i januar trenger indeksen 37 måneder før siste publiserte måned.
    expect(Number(time?.selection.values[0])).toBeGreaterThanOrEqual(38);
  });
});

describe("fetchPriceIndex", () => {
  it("POST-er spørringen med identifiserende User-Agent og parser svaret", async () => {
    const fetchImpl = respondWith(new Response(JSON.stringify(MINI_RESPONSE), { status: 200 }));
    const { parsed } = await fetchPriceIndex({ fetchImpl });
    expect(parsed.groups).toEqual([{ code: "01.1.2", label: "Kjøtt (IV)", values: [102.2] }]);

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://data.ssb.no/api/v0/no/table/14700/");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("User-Agent")).toContain("etisk-mat");
  });

  it("kaster en forklarende feil ved ikke-2xx-svar", async () => {
    const fetchImpl = respondWith(new Response("feil", { status: 503 }));
    await expect(fetchPriceIndex({ fetchImpl })).rejects.toThrow(/503/);
  });
});
