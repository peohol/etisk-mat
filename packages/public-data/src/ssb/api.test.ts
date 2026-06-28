import { describe, expect, it, vi } from "vitest";
import { buildFoodGroupQuery, fetchKpiFoodGroups } from "./api";
import { SSB_FOOD_GROUP_CODES, SSB_GROUP_DIMENSION } from "./rawSchema";

/** Et minimalt, gyldig JSON-stat2-svar (1 gruppe × 2 statistikkvariabler × 1 måned). */
const MINI_RESPONSE = {
  version: "2.0",
  class: "dataset",
  label: "14700: Konsumprisindeks",
  source: "Statistisk sentralbyrå",
  updated: "2026-06-10T06:00:00Z",
  role: { time: ["Tid"], metric: ["ContentsCode"] },
  id: ["VareTjenesteGrp", "ContentsCode", "Tid"],
  size: [1, 2, 1],
  dimension: {
    VareTjenesteGrp: { category: { index: { "01.1.2": 0 }, label: { "01.1.2": "Kjøtt (IV)" } } },
    ContentsCode: {
      category: {
        index: { KpiIndMnd: 0, Tolvmanedersendring: 1 },
        label: {
          KpiIndMnd: "Konsumprisindeks (2025=100)",
          Tolvmanedersendring: "12-måneders endring (prosent)",
        },
      },
    },
    Tid: { category: { index: { "2026M05": 0 }, label: { "2026M05": "2026M05" } } },
  },
  value: [102.2, 5],
};

describe("buildFoodGroupQuery", () => {
  it("spør om de kuraterte matvaregruppene, alle fire statistikkvariablene og siste måned", () => {
    const query = buildFoodGroupQuery();
    const groupItem = query.query.find((q) => q.code === SSB_GROUP_DIMENSION);
    expect(groupItem?.selection.values).toEqual([...SSB_FOOD_GROUP_CODES]);
    const contents = query.query.find((q) => q.code === "ContentsCode");
    expect(contents?.selection.values).toEqual([
      "KpiIndMnd",
      "Manedsendring",
      "Tolvmanedersendring",
      "KpiVektMnd",
    ]);
    const tid = query.query.find((q) => q.code === "Tid");
    expect(tid?.selection).toEqual({ filter: "top", values: ["1"] });
    expect(query.response.format).toBe("json-stat2");
  });
});

describe("fetchKpiFoodGroups", () => {
  it("POST-er spørringen med identifiserende User-Agent og parser svaret", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify(MINI_RESPONSE), { status: 200 }),
      ) as unknown as typeof fetch;

    const { parsed, query } = await fetchKpiFoodGroups({
      fetchImpl,
      endpoint: "https://data.ssb.no/api/v0/no/table/14700/",
    });

    expect(parsed.groups).toEqual([
      {
        code: "01.1.2",
        label: "Kjøtt (IV)",
        byContent: { KpiIndMnd: 102.2, Tolvmanedersendring: 5 },
      },
    ]);
    expect(query.response.format).toBe("json-stat2");

    const mock = fetchImpl as unknown as ReturnType<typeof vi.fn>;
    const [url, init] = mock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("data.ssb.no");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers["User-Agent"]).toContain("etisk-mat");
    expect(headers["Content-Type"]).toBe("application/json");
  });

  it("kaster en forklarende feil ved ikke-2xx-svar", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response("feil", { status: 503, statusText: "Service Unavailable" }),
      ) as unknown as typeof fetch;
    await expect(fetchKpiFoodGroups({ fetchImpl })).rejects.toThrow(/503/);
  });
});
