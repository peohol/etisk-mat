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
function searchResponse(products: Record<string, unknown>[]) {
  return new Response(JSON.stringify({ data: products }), { status: 200 });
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
      name: "lettmelk",
      densityGramPerMl: 1.03,
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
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

  it("faller tilbake til navne-søk (filtrert på match) når EAN ikke gir konverterbart treff", async () => {
    const fetchImpl = vi
      .fn()
      // 1) EAN-oppslag: tomt.
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { ean: "x", products: [] } }), { status: 200 }),
      )
      // 2) navne-søk: ett treff som inneholder «hvetemel».
      .mockResolvedValueOnce(
        searchResponse([
          {
            name: "Møllerens Hvetemel 2kg",
            current_price: 50,
            weight: 2,
            weight_unit: "kg",
            store: { name: "KIWI" },
          },
        ]),
      ) as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-hvetemel",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: MAP,
    });
    expect(result.status).toBe("acquired");
    expect(result.nokPerKg).toBe(25);
    expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(2);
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

  it("ingen produkt-treff → no_match, ingenting skrevet", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { ean: "x", products: [] } }), { status: 200 }),
      )
      .mockResolvedValueOnce(searchResponse([])) as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-hvetemel",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: MAP,
    });
    expect(result.status).toBe("no_match");
    expect(readRows()).toHaveLength(0);
  });

  it("ukuratert navne-søk luker falske sammensetninger: «erter» velger aldri kikertprisen (Fase A-funn #6)", async () => {
    // Kikertene er BILLIGST per kg – uten unntakslisten hadde de vunnet det deterministiske prisvalget.
    const fetchImpl = vi.fn().mockResolvedValue(
      searchResponse([
        {
          name: "Kikerter 380g",
          ean: "222",
          current_price: 10,
          weight: 380,
          weight_unit: "g",
          store: { name: "KIWI" },
        },
        {
          name: "Erter Gule Tørrede 500g",
          ean: "333",
          current_price: 17.9,
          weight: 500,
          weight_unit: "g",
          store: { name: "MENY" },
        },
      ]),
    ) as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-erter",
      name: "erter",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: [],
      retrievedAt: "2026-07-03T00:00:00.000Z",
    });
    expect(result.status).toBe("acquired");
    expect(result.productName).toBe("Erter Gule Tørrede 500g");
    expect(result.nokPerKg).toBeCloseTo(35.8, 5);
  });

  it("ukuratert navne-søk: KUN falske sammensetninger gir ærlig no_match – aldri feil pris", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        searchResponse([
          {
            name: "Kikerter 380g",
            ean: "222",
            current_price: 10,
            weight: 380,
            weight_unit: "g",
            store: { name: "KIWI" },
          },
        ]),
      ) as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-erter",
      name: "erter",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: [],
    });
    expect(result.status).toBe("no_match");
    expect(readRows()).toHaveLength(0);
  });

  it("ukuratert navne-søk luker ikke-representative produkter (bearbeidet/barnemat)", async () => {
    // Tomatsuppen er billigst per kg, men er ikke en råvarepris – tomatene velges.
    const fetchImpl = vi.fn().mockResolvedValue(
      searchResponse([
        {
          name: "Tomatsuppe 500g",
          ean: "444",
          current_price: 12,
          weight: 500,
          weight_unit: "g",
          store: { name: "KIWI" },
        },
        {
          name: "Tomater 400g",
          ean: "555",
          current_price: 22,
          weight: 400,
          weight_unit: "g",
          store: { name: "MENY" },
        },
      ]),
    ) as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-tomat",
      name: "tomat",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: [],
    });
    expect(result.status).toBe("acquired");
    expect(result.productName).toBe("Tomater 400g");
  });

  it("ukuratert navne-søk bevarer lovlig sammensetnings-matching («melk» → «Lettmelk»)", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(
        searchResponse([
          {
            name: "Tine Lettmelk 1 l",
            ean: "666",
            current_price: 20.6,
            weight: 1,
            weight_unit: "l",
            store: { name: "KIWI" },
          },
        ]),
      ) as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-melk",
      name: "melk",
      densityGramPerMl: 1.03,
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
      mapping: [],
    });
    expect(result.status).toBe("acquired");
    expect(result.productName).toBe("Tine Lettmelk 1 l");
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
      .mockResolvedValueOnce(eanResponse("Olivenolje 1l", 60, 1, "l"))
      .mockResolvedValueOnce(
        searchResponse([
          {
            name: "Olivenolje 1l",
            current_price: 60,
            weight: 1,
            weight_unit: "l",
            store: { name: "KIWI" },
          },
        ]),
      ) as unknown as typeof fetch;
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
    // Selv MED nøkkel og et navne-søk (slik auto-innhentingen kaller for u-mappede ingredienser) skal
    // vann avvises FØR nettverk – ingen feilaktig flaskevannspris.
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-mvt-vann",
      name: "vann",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
    });
    expect(result.status).toBe("denied");
    expect(fetchImpl as unknown as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
    expect(readRows()).toHaveLength(0);
  });

  it("ukjent ingrediens uten mapping og uten navn → no_match (forsøker ikke å gjette)", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const result = await runPriceAcquire({
      ingredientId: "ing-ukjent",
      apiToken: "tok",
      fetchImpl,
      fixturesDir,
    });
    expect(result.status).toBe("no_match");
    expect(fetchImpl as unknown as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
  });
});
