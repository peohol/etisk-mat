import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KassalappPriceSelection } from "./priceList";
import { runPriceAcquire } from "./acquireRunner";
import type { KassalappIngredientMapping } from "./ingredientMap";

const SELECTION_FILE = "kassalapp-price-selection.json";

/** Et Kassalapp-svar (EAN-wrapper-formen) med ett konverterbart produkt. */
function eanResponse(
  name: string,
  price: number,
  weight: number,
  unit: string,
  store = "KIWI",
  ean = "111",
) {
  return new Response(
    JSON.stringify({
      data: {
        ean,
        products: [
          {
            name,
            ean,
            current_price: price,
            weight,
            weight_unit: unit,
            store: { name: store },
            url: "https://kassal.app/p",
          },
        ],
      },
    }),
    { status: 200 },
  );
}

const MAP: KassalappIngredientMapping[] = [
  {
    ingredientId: "ing-mvt-hvetemel",
    ean: "7020650113205",
    search: "hvetemel",
    match: "hvetemel",
    note: "test",
  },
];

describe("runPriceAcquire (ADR 0090, best-effort)", () => {
  let fixturesDir: string;

  beforeEach(() => {
    fixturesDir = mkdtempSync(join(tmpdir(), "kassal-price-"));
    writeFileSync(join(fixturesDir, SELECTION_FILE), "[]\n");
  });
  afterEach(() => {
    fixturesDir = "";
  });

  function readRows() {
    return KassalappPriceSelection.parse(
      JSON.parse(readFileSync(join(fixturesDir, SELECTION_FILE), "utf8")),
    );
  }

  it("henter pris via pinnet EAN og skriver én rad (kuratert vektvare)", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        eanResponse("Møllerens Hvetemel 2kg", 50, 2, "kg"),
      ) as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-hvetemel",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: MAP,
      retrievedAt: "2026-06-16T00:00:00.000Z",
    });
    expect(result.status).toBe("acquired");
    expect(result.nokPerKg).toBe(25); // 50 kr / 2 kg
    const rows = readRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.ingredientId).toBe("ing-mvt-hvetemel");
    expect(rows[0]?.nokPerKg).toBe(25);
    expect(rows[0]?.basis).toBe("weight");
    // Pinnet EAN-oppslag brukt (ett kall, ingen reserve-søk nødvendig).
    expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1);
  });

  it("regner volumvare om via injisert tetthet (melk: l → kg)", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(eanResponse("Tine Lettmelk 1 l", 20.6, 1, "l")) as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-melk",
      densityGramPerMl: 1.03,
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: [
        {
          ingredientId: "ing-mvt-melk",
          ean: "111",
          search: "melk",
          match: "lettmelk",
          note: "test",
        },
      ],
      retrievedAt: "2026-06-16T00:00:00.000Z",
    });
    expect(result.status).toBe("acquired");
    // 20,6 kr / (1 l × 1,03 kg/l) = 20 kr/kg.
    expect(result.nokPerKg).toBeCloseTo(20, 5);
    expect(readRows()[0]?.basis).toBe("volume");
  });

  it("velger DETERMINISTISK laveste gyldige NOK/kg fra flere treff", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            ean: "111",
            products: [
              {
                name: "Hvetemel 1kg Dyr",
                ean: "111",
                current_price: 40,
                weight: 1,
                weight_unit: "kg",
                store: { name: "Meny" },
              },
              {
                name: "Hvetemel 1kg Billig",
                ean: "111",
                current_price: 12,
                weight: 1,
                weight_unit: "kg",
                store: { name: "KIWI" },
              },
            ],
          },
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-hvetemel",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: MAP,
    });
    expect(result.status).toBe("acquired");
    expect(result.nokPerKg).toBe(12);
    expect(result.store).toBe("KIWI");
  });

  it("dry-run skriver INGENTING, men rapporterer prisen", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        eanResponse("Møllerens Hvetemel 2kg", 50, 2, "kg"),
      ) as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-hvetemel",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: MAP,
      dryRun: true,
    });
    expect(result.status).toBe("acquired");
    expect(result.nokPerKg).toBe(25);
    expect(readRows()).toHaveLength(0);
  });

  it("UTEN nøkkel: status no_token, INGEN nettverkskall, ingenting skrevet (best-effort hopp)", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-hvetemel",
      env: {},
      fetchImpl,
      fixturesDir,
      mapping: MAP,
    });
    expect(result.status).toBe("no_token");
    expect(fetchImpl as unknown as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
    expect(readRows()).toHaveLength(0);
  });

  it("den kuraterte varen finnes ikke lenger → no_match etter ETT kall, aldri et navnesøk etter en erstatning", async () => {
    const fetchImpl = vi.fn(
      async (_url: string) =>
        new Response(JSON.stringify({ data: { ean: "x", products: [] } }), { status: 200 }),
    );
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-hvetemel",
      apiToken: "tok",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      fixturesDir,
      mapping: MAP,
    });
    expect(result.status).toBe("no_match");
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
      "https://kassal.app/api/v1/products/ean/7020650113205",
    ]);
    expect(readRows()).toHaveLength(0);
  });

  it("kuratert EAN-oppslag setter IKKE et bånd (samme produkt per butikk – overlates til batch-skriptet)", async () => {
    // Flere butikk-rader for SAMME EAN er ikke et vareutvalg; runneren skal da la båndet stå tomt.
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: {
            ean: "111",
            products: [
              {
                name: "Møllerens Hvetemel 1kg",
                ean: "111",
                current_price: 20,
                weight: 1,
                weight_unit: "kg",
                store: { name: "KIWI" },
              },
              {
                name: "Møllerens Hvetemel 1kg",
                ean: "111",
                current_price: 24,
                weight: 1,
                weight_unit: "kg",
                store: { name: "MENY" },
              },
            ],
          },
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-hvetemel",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: MAP,
    });
    expect(result.status).toBe("acquired");
    expect(result.nokPerKg).toBe(20);
    expect(readRows()[0]?.nokPerKgLow).toBeUndefined();
  });

  it("velger dagligvare foran en billigere restsalgsbutikk (#641)", async () => {
    const row = (price: number, name: string, code: string) => ({
      name: "Møllerens Hvetemel 1kg",
      current_price: price,
      weight: 1,
      weight_unit: "kg",
      store: { name, code },
    });
    const products = [row(9, "Holdbart", "HOLDBART"), row(24, "Meny", "MENY_NO")];
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ data: { ean: "111", products } })),
      ) as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-hvetemel",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: MAP,
    });
    expect(result).toMatchObject({ status: "acquired", nokPerKg: 24, store: "Meny" });
  });

  it("en fersk pris fra en annen butikk slår en gammel dagligvarepris (#640 før #641)", async () => {
    const row = (price: number, name: string, code: string, date: string) => ({
      name: "Møllerens Hvetemel 1kg",
      current_price: { price, date },
      weight: 1,
      weight_unit: "kg",
      store: { name, code },
    });
    const products = [
      row(18, "Meny", "MENY_NO", "2023-05-02T00:00:00.000Z"),
      row(31, "Engrosnett", "ENGROSSNETT_NO", "2026-12-30T00:00:00.000Z"),
    ];
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ data: { ean: "111", products } })),
      ) as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-hvetemel",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: MAP,
    });
    expect(result).toMatchObject({ status: "acquired", nokPerKg: 31, store: "Engrosnett" });
  });

  it("nettverks-/API-feil → status error (kaster ALDRI), ingenting skrevet", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        new Response("nope", { status: 429, statusText: "Too Many Requests" }),
      ) as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-hvetemel",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: MAP,
    });
    expect(result.status).toBe("error");
    expect(result.message).toContain("429");
    expect(readRows()).toHaveLength(0);
  });

  it("volumvare UTEN tetthet → no_match (gjetter ikke), ingenting skrevet", async () => {
    // Eget mapping-oppslag + friske svar (en Response-body kan bare leses én gang). Olje uten
    // injisert tetthet kan ikke regnes om → ingen konverterbar kandidat → no_match.
    const oilMap: KassalappIngredientMapping[] = [
      {
        ingredientId: "ing-mvt-olivenolje",
        ean: "7311041019801",
        search: "olivenolje",
        match: "olivenolje",
        note: "test",
      },
    ];
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(eanResponse("Olivenolje 1l", 60, 1, "l")) as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-olivenolje",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: oilMap,
    });
    expect(result.status).toBe("no_match");
    expect(readRows()).toHaveLength(0);
  });

  it("ingrediens som alt har en prisrad → already_present, INGEN nettverkskall", async () => {
    const existing = [
      {
        ingredientId: "ing-mvt-hvetemel",
        productName: "Gammel mel",
        nokPerKg: 30,
        currency: "NOK",
        packageWeight: 1,
        packageUnit: "kg",
        weightSource: "field",
        basis: "weight",
        retrievedAt: "2026-06-01T00:00:00.000Z",
      },
    ];
    writeFileSync(join(fixturesDir, SELECTION_FILE), `${JSON.stringify(existing, null, 2)}\n`);
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-hvetemel",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: MAP,
    });
    expect(result.status).toBe("already_present");
    expect(result.nokPerKg).toBe(30);
    expect(fetchImpl as unknown as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
  });

  it("vann står på prisdenylisten → denied, INGEN nettverkskall, ingenting skrevet (ADR 0139)", async () => {
    // Selv MED nøkkel skal
    // vann avvises FØR nettverk – ingen feilaktig flaskevannspris.
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-vann",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
    });
    expect(result.status).toBe("denied");
    expect(fetchImpl as unknown as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
    expect(readRows()).toHaveLength(0);
  });

  // Varene er de faktiske Kassalapp-treffene 26.12.2026 (issue #636) som laveste kr/kg ville valgt.
  it.each([
    ["ing-mvt-tomat", "Tortiglioni Tomat Skinke 12mnd 250g Hipp", 29.9, 250, "g"],
    ["ing-mvt-kremflote", "Riskrem m/Kremfløte 0,75l Hennig Olsen", 49.9, 0.75, "l"],
    ["ing-mvt-sukker", "Bringebærgele Rosa u/sukker 500ml Piano", 27.9, 500, "ml"],
    ["ing-mvt-melk", "Soyadessert Mørk Sjoko u/melk 4x125g Alpro", 41.9, 500, "g"],
    ["ing-mvt-lok", "Rørvik Storball med Løk 395g", 58.9, 395, "g"],
  ])(
    "ingen kuratert vare for %s → ingen pris og intet søk (#636)",
    async (ingredientId, name, price, weight, unit) => {
      const fetchImpl = vi.fn(async () => eanResponse(name, price, weight, unit));
      const result = await runPriceAcquire({
        ingredientId,
        densityGramPerMl: 1,
        apiToken: "tok",
        fetchImpl: fetchImpl as unknown as typeof fetch,
        fixturesDir,
        mapping: MAP,
      });
      expect(result.status).toBe("no_curated_product");
      expect(result.nokPerKg).toBeUndefined();
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(readRows()).toHaveLength(0);
    },
  );
});
