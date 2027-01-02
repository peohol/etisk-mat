import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { KassalappProduct, KassalappRateLimitError } from "@etisk-mat/public-data";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleAvailability, isSameProduct, sightingsOf } from "./availabilityCli";
import { loadAvailability } from "./fileStores";

const NOW = "2027-01-02T12:00:00.000Z";
const product = (name: string, code: string, date = NOW, brand?: string) =>
  KassalappProduct.parse({
    name,
    brand,
    store: { code },
    current_price: { price: 20, date },
  });

describe("treff i butikkene", () => {
  it.each([
    ["Prior Kyllingfilet 600g", "Prior", "kyllingfilet", true],
    ["Norske Gulrøtter 750g", null, "gulrøtter", true],
    ["Tomater 500g", null, "tomat", true],
    ["Tomatsuppe 1 l", null, "tomat", false],
    ["Kalve-fond 200g", null, "kalv", false],
    ["Pizza med tomat", "Grandiosa", "tomat", false],
    ["Hvite bønner i tomatsaus", null, "hvite bønner", true],
    ["Kidneybønner 400g", null, "hvite bønner", false],
  ])("%s", (name, brand, term, expected) => {
    expect(isSameProduct({ name, brand }, term)).toBe(expected);
  });

  it("teller bare dagligvare, og viser det enkleste produktet i hver kjede", () => {
    const found = sightingsOf(
      [
        product("Tomater hakkede 390g", "MENY_NO"),
        product("Tomat", "MENY_NO"),
        product("Tomat", "SPAR_NO", "2024-01-01T00:00:00.000Z"),
        product("Tomat", "ENGROSSNETT_NO"),
      ],
      "tomat",
    );
    expect(found).toMatchObject([
      { chain: "MENY_NO", product: "Tomat" },
      { chain: "SPAR_NO", lastSeen: "2024-01-01T00:00:00.000Z" },
    ]);
  });
});

describe("pnpm pipeline availability", () => {
  let root: string;
  let baseDir: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "availability-"));
    baseDir = path.join(root, "pipeline");
    await mkdir(baseDir, { recursive: true });
  });
  afterEach(() => rm(root, { recursive: true, force: true }));
  const run = (terms: string[], products: KassalappProduct[], dryRun = false) =>
    handleAvailability(baseDir, {
      terms,
      dryRun,
      now: () => new Date(NOW),
      search: () => Promise.resolve(products),
    });

  it("skriver en vare butikkene viser at er vanlig, og gjør aldri et tomt søk til en vurdering", async () => {
    const shops = [product("Egg 12 stk", "BUNNPRIS"), product("Egg 6 stk", "SPAR_NO")];
    await run(["ing-mvt-egg=egg"], shops, true);
    expect(await loadAvailability(baseDir)).toBeUndefined();
    await run(["ing-mvt-egg=egg"], shops);
    expect((await run(["ing-mvt-ghee=ghee"], [])).message).toContain("Må vurderes: 1");
    expect(await loadAvailability(baseDir)).toMatchObject({
      entries: [{ ingredientId: "ing-mvt-egg", class: "common", confidence: 0.8 }],
    });
    expect(await run(["ing-finnes-ikke=noe"], [])).toMatchObject({ ok: false });
  });

  it("overskriver ikke en vurdering noen har gjort, når den bare leter etter det som mangler", async () => {
    await mkdir(path.join(root, "availability"));
    const entries = [
      {
        ingredientId: "ing-mvt-egg",
        class: "unknown",
        basis: { checkedAt: NOW },
        confidence: 0.3,
      },
    ];
    await writeFile(
      path.join(root, "availability", "ingredients.json"),
      JSON.stringify({ entries }),
    );
    await run([], [product("Egg", "BUNNPRIS"), product("Egg", "SPAR_NO")]);
    expect(await loadAvailability(baseDir)).toMatchObject({ entries: [{ class: "unknown" }] });
  });

  it("venter når Kassalapp ber om det, og prøver igjen", async () => {
    const waits: number[] = [];
    let calls = 0;
    await handleAvailability(baseDir, {
      terms: ["ing-mvt-egg=egg"],
      search: () =>
        (calls += 1) === 1 ? Promise.reject(new KassalappRateLimitError(7)) : Promise.resolve([]),
      wait: (ms) => Promise.resolve(void waits.push(ms)),
    });
    expect([calls, waits]).toEqual([2, [7000]]);
  });
});
