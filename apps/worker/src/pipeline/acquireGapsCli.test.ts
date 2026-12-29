import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiFood } from "@etisk-mat/matvaretabellen";
import { handleAcquireGaps } from "./acquireGapsCli";

const TS = "2026-06-14T10:00:00.000Z";

/** Ingenting er hentet fra før. Testene skal ikke avhenge av hva som står i utvalget i dag. */
const NOTHING_KNOWN = {
  alreadyMappedEnv: new Set<string>(),
  alreadyMappedBio: new Set<string>(),
  alreadyMappedWelfare: new Set<string>(),
  alreadyPricedIds: new Set<string>(),
  envProductById: new Map<string, string>(),
};

/** Minimal gyldig ApiFood (konstituenter trengs ikke i dry-run – buildAcquiredRow hoppes over). */
function food(foodId: string, foodGroupId: string, foodName: string): ApiFood {
  return {
    foodId,
    foodGroupId,
    foodName,
    energy: { sourceId: "S1", quantity: 100, unit: "kJ" },
    calories: { sourceId: "S1", quantity: 24, unit: "kcal" },
    constituents: [],
  };
}

// Fake-katalog: brokkoli (entydig), paprika (to varianter → tvetydig), fløte (entydig, meieri).
const CATALOGUE: ApiFood[] = [
  food("99.001", "6.2", "Brokkoli, rå"),
  food("99.010", "6.2", "Paprika, rød, rå"),
  food("99.011", "6.2", "Paprika, grønn, rå"),
  food("99.020", "01.1", "Fløte, rå"),
  food("99.040", "13.2", "Banan, rå"),
];

const RECIPE = {
  id: "recipe-test-gryte",
  title: "Testgryte",
  slug: "testgryte",
  servings: 4,
  ingredients: [
    {
      ingredientId: "ing-brokkoli",
      displayQuantity: 200,
      displayUnit: "g",
      canonicalQuantity: 200,
      canonicalUnit: "g",
    },
    {
      ingredientId: "ing-paprika",
      displayQuantity: 100,
      displayUnit: "g",
      canonicalQuantity: 100,
      canonicalUnit: "g",
    },
    {
      ingredientId: "ing-flote",
      displayQuantity: 200,
      displayUnit: "ml",
      canonicalQuantity: 200,
      canonicalUnit: "ml",
    },
    {
      ingredientId: "ing-banan",
      displayQuantity: 100,
      displayUnit: "g",
      canonicalQuantity: 100,
      canonicalUnit: "g",
    },
  ],
  steps: ["Bland alt.", "Server."],
  source: {
    id: "src-meta-1",
    sourceType: "manual_entry",
    title: "Godkjent kilde",
    url: "https://example.com/x",
    retrievedAt: TS,
  },
  createdAt: TS,
  updatedAt: TS,
};

const EXTRACT = {
  title: "Testgryte",
  language: "nb",
  ingredientLines: ["200 g brokkoli", "1 paprika", "2 dl fløte", "1 banan"],
  steps: ["Bland alt.", "Server."],
  servings: 4,
  sourceUrl: "https://example.com/x",
};

const CANDIDATE = {
  id: "cand-acq-1",
  status: "deduped",
  sourceRecordId: "src-etisk-mat-egne-oppskrifter",
  sourceUrl: "https://example.com/x",
  fingerprint: "url:example.com/x",
  recipeId: "recipe-test-gryte",
  discoveredAt: TS,
  statusChangedAt: TS,
};

describe("handleAcquireGaps (ADR 0076)", () => {
  let baseDir: string;
  let nutritionFixturesDir: string;
  let impactFixturesDir: string;
  let priceFixturesDir: string;

  beforeEach(async () => {
    baseDir = await mkdtemp(path.join(tmpdir(), "acq-gaps-"));
    await mkdir(path.join(baseDir, "candidates"), { recursive: true });
    await mkdir(path.join(baseDir, "work", CANDIDATE.id), { recursive: true });
    await writeFile(
      path.join(baseDir, "candidates", `${CANDIDATE.id}.json`),
      JSON.stringify(CANDIDATE),
    );
    await writeFile(
      path.join(baseDir, "work", CANDIDATE.id, "recipe.json"),
      JSON.stringify(RECIPE),
    );
    await writeFile(
      path.join(baseDir, "work", CANDIDATE.id, "extract.json"),
      JSON.stringify(EXTRACT),
    );

    nutritionFixturesDir = await mkdtemp(path.join(tmpdir(), "acq-nut-"));
    await writeFile(path.join(nutritionFixturesDir, "acquired-selection.json"), "[]\n");
    impactFixturesDir = await mkdtemp(path.join(tmpdir(), "acq-imp-"));
    for (const f of [
      "acquired-environment-selection.json",
      "acquired-biodiversity-selection.json",
      "acquired-welfare-selection.json",
    ]) {
      await writeFile(path.join(impactFixturesDir, f), "[]\n");
    }
    priceFixturesDir = await mkdtemp(path.join(tmpdir(), "acq-pris-"));
    await writeFile(path.join(priceFixturesDir, "kassalapp-price-selection.json"), "[]\n");
  });

  afterEach(() => {
    baseDir = nutritionFixturesDir = impactFixturesDir = priceFixturesDir = "";
  });

  function run(dryRun: boolean) {
    return handleAcquireGaps(CANDIDATE.id, baseDir, {
      ...NOTHING_KNOWN,
      dryRun,
      foods: CATALOGUE,
      nutritionFixturesDir,
      impactFixturesDir,
      // Pris er best-effort og uavhengig (ADR 0090) – holdes AV i dimensjons-/dekningstestene
      // (og uten nettverk i CI). Egne pris-tester under dekker pris-stien eksplisitt.
      priceEnabled: false,
    });
  }

  it("henter full dekning for entydige, flagger delvis/tvetydig til manuell vurdering", async () => {
    const result = await run(true);
    expect(result.ok).toBe(true);
    // Brokkoli (entydig grønnsak): full dekning ernæring + miljø + biodiversitet (ingen review).
    const brokkoli = result.message.split("\n").find((l) => l.includes("ing-brokkoli")) ?? "";
    expect(brokkoli).toMatch(/HENTET.*ing-mvt-brokkoli.*ernæring.*P&N.*biodiversitet/);
    expect(brokkoli).not.toContain("manuell vurdering");
    // Kategorien følger matvaregruppe 6.2.
    expect(brokkoli).toContain("[grønnsak]");
    // Fløte (meieri): kildedyret er ukjent (meieri kan være ku/geit/sau), så velferd kan ikke
    // auto-innhentes deterministisk → DELVIS + flagg for kildedyr-klassifisering (ADR 0138).
    const flote = result.message.split("\n").find((l) => l.includes("ing-flote")) ?? "";
    expect(flote).toContain("DELVIS");
    expect(flote).toContain("dyrevelferd (kildedyr ukjent");
    expect(result.message).not.toContain("dyrevelferd (melkeku)");
    // Banan har fått et trinn i biodiversitets-rubrikken (#805), så alt hentes.
    const banan = result.message.split("\n").find((l) => l.includes("ing-banan")) ?? "";
    expect(banan).toContain("HENTET");
    expect(banan).not.toContain("manuell vurdering");
    // Paprika (to varianter → tvetydig): review.
    expect(result.message).toMatch(/REVIEW.*ing-paprika/s);
    expect(result.message).toMatch(/2 fullt hentet, 1 delvis.*1 til review/);
  });

  it("dry-run skriver ingenting til fixturene", async () => {
    const { readFileSync } = await import("node:fs");
    await run(true);
    expect(
      JSON.parse(
        readFileSync(path.join(impactFixturesDir, "acquired-environment-selection.json"), "utf8"),
      ),
    ).toHaveLength(0);
    expect(
      JSON.parse(
        readFileSync(path.join(impactFixturesDir, "acquired-biodiversity-selection.json"), "utf8"),
      ),
    ).toHaveLength(0);
  });

  it("henter ikke en vare som alt er et utkast, og lager aldri to med samme navn", async () => {
    // Slik ble «Kylling» (filet) og «Spinat» hentet ved siden av utkastene med samme slug (PR 909).
    const ingredients = path.join(baseDir, "ingredients");
    await mkdir(ingredients, { recursive: true });
    for (const [slug, canonicalName] of [
      ["kylling", "Kylling"],
      ["spinat", "Spinat"],
    ] as const) {
      const draft = {
        id: `ing-${slug}`,
        slug,
        canonicalName,
        category: "grønnsak",
        createdAt: TS,
        updatedAt: TS,
      };
      await writeFile(path.join(ingredients, `ing-${slug}.json`), JSON.stringify(draft));
    }
    const line = (ingredientId: string, condition?: string) => ({
      ...RECIPE.ingredients[0],
      ingredientId,
      ...(condition ? { condition } : {}),
    });
    const outcomes = async (ingredientId: string, sourceLine: string, condition?: string) => {
      const work = path.join(baseDir, "work", CANDIDATE.id);
      const recipe = { ...RECIPE, ingredients: [line(ingredientId, condition)] };
      await writeFile(path.join(work, "recipe.json"), JSON.stringify(recipe));
      const extract = { ...EXTRACT, ingredientLines: [sourceLine] };
      await writeFile(path.join(work, "extract.json"), JSON.stringify(extract));
      const result = await handleAcquireGaps(CANDIDATE.id, baseDir, {
        ...NOTHING_KNOWN,
        dryRun: true,
        foods: [
          food("03.205", "3.3", "Kylling, filet, uten skinn, rå"),
          food("06.064", "6.2", "Spinat, rå"),
        ],
        nutritionFixturesDir,
        impactFixturesDir,
        priceEnabled: false,
      });
      return result.message.split("\n").find((text) => text.includes(ingredientId)) ?? "";
    };
    expect(await outcomes("ing-spinat", "200 g spinach")).toMatch(/UTKAST.*ing-spinat/);
    expect(await outcomes("ing-spinat", "200 g fresh spinach", "fersk")).toMatch(
      /REVIEW.*utkastet ing-spinat/,
    );
    expect(await outcomes("ing-kylling", "500 g chicken")).toMatch(/UTKAST.*ing-kylling/);
  });

  it("lar en ingrediens med AGRIBALYSE-fallback beholde den, uten P&N-rad (#669)", async () => {
    const line = { ...RECIPE.ingredients[0], ingredientId: "ing-avokado" };
    const work = path.join(baseDir, "work", CANDIDATE.id);
    await writeFile(
      path.join(work, "recipe.json"),
      JSON.stringify({ ...RECIPE, ingredients: [line] }),
    );
    await writeFile(
      path.join(work, "extract.json"),
      JSON.stringify({ ...EXTRACT, ingredientLines: ["200 g avocado"] }),
    );

    const result = await handleAcquireGaps(CANDIDATE.id, baseDir, {
      ...NOTHING_KNOWN,
      dryRun: true,
      foods: [food("99.060", "6.2", "Avokado, rå")],
      nutritionFixturesDir,
      impactFixturesDir,
      priceEnabled: false,
    });

    expect(result.ok).toBe(true);
    expect(result.message).toContain("ing-mvt-avokado");
    expect(result.message).not.toMatch(/P&N|vurdering: miljø/);
  });

  it("henter varianten oppskriften ber om, og melder ukjent kategori til vurdering (#674)", async () => {
    const line = (ingredientId: string, condition?: string) => ({
      ...RECIPE.ingredients[0],
      ingredientId,
      ...(condition ? { condition } : {}),
    });
    const work = path.join(baseDir, "work", CANDIDATE.id);
    await writeFile(
      path.join(work, "recipe.json"),
      JSON.stringify({
        ...RECIPE,
        ingredients: [line("ing-spinat", "frossen"), line("ing-brunt-sukker"), line("ing-ketchup")],
      }),
    );
    await writeFile(
      path.join(work, "extract.json"),
      JSON.stringify({
        ...EXTRACT,
        ingredientLines: ["200 g spinach", "200 g brown sugar", "200 g ketchup"],
      }),
    );

    const result = await handleAcquireGaps(CANDIDATE.id, baseDir, {
      ...NOTHING_KNOWN,
      dryRun: true,
      foods: [
        food("06.064", "6.2", "Spinat, rå"),
        food("06.065", "6.2", "Spinat, fryst, rå"),
        food("09.001", "7.1", "Sukker, brunt"),
        food("06.200", "6.6", "Ketchup, tomatketchup"),
      ],
      nutritionFixturesDir,
      impactFixturesDir,
      priceEnabled: false,
    });

    const lineFor = (id: string) => result.message.split("\n").find((l) => l.includes(id)) ?? "";
    expect(lineFor("ing-spinat")).toContain("«Spinat, fryst, rå»");
    expect(lineFor("ing-spinat")).toContain("[grønnsak]");
    expect(lineFor("ing-brunt-sukker")).toContain("kategori");
    expect(lineFor("ing-ketchup")).toMatch(/\[annet\].*til manuell vurdering:.*kategori/);
  });

  it("hopper over biodiversitet for ingrediens som alt er i kuratert BIO_ROWS (regresjon – ellers dup-crash)", async () => {
    // Uten denne vakta ville en allerede-kuratert ingrediens fått en DUPLIKAT biodiversitets-mapping
    // skrevet til fixturen, som bryter ALL_BIO_ROWS-invarianten ved neste innlasting.
    const result = await handleAcquireGaps(CANDIDATE.id, baseDir, {
      ...NOTHING_KNOWN,
      dryRun: true,
      foods: CATALOGUE,
      nutritionFixturesDir,
      impactFixturesDir,
      alreadyMappedBio: new Set<string>(["ing-mvt-brokkoli"]),
      priceEnabled: false,
    });
    const brokkoliLine = result.message.split("\n").find((l) => l.includes("ing-brokkoli")) ?? "";
    expect(brokkoliLine).toContain("ing-mvt-brokkoli");
    expect(brokkoliLine).not.toContain("biodiversitet");
    // Miljø (P&N) skal LIKEVEL hentes – env og bio er gated uavhengig (env på P&N-dekning, ikke
    // det aggregerte miljøkartet, Codex P2).
    expect(brokkoliLine).toContain("miljø");
  });

  it("tråder eksisterende P&N-produkt til biodiversitet ved top-up (Codex P2)", async () => {
    // Ingrediens som alt har miljømapping (env hoppes over) men mangler biodiversitet. Produktet
    // «Palm Oil» MÅ gi very_high – ikke kategori-fallbacken (fett_olje → low).
    const candId = "cand-olje";
    await mkdir(path.join(baseDir, "work", candId), { recursive: true });
    await writeFile(
      path.join(baseDir, "candidates", `${candId}.json`),
      JSON.stringify({ ...CANDIDATE, id: candId, recipeId: "recipe-olje" }),
    );
    await writeFile(
      path.join(baseDir, "work", candId, "recipe.json"),
      JSON.stringify({
        ...RECIPE,
        id: "recipe-olje",
        slug: "olje",
        ingredients: [
          {
            ingredientId: "ing-testolje",
            displayQuantity: 15,
            displayUnit: "g",
            canonicalQuantity: 15,
            canonicalUnit: "g",
          },
        ],
      }),
    );
    await writeFile(
      path.join(baseDir, "work", candId, "extract.json"),
      JSON.stringify({ ...EXTRACT, title: "Olje", ingredientLines: ["1 ss testolje"] }),
    );

    const result = await handleAcquireGaps(candId, baseDir, {
      ...NOTHING_KNOWN,
      dryRun: true,
      foods: [food("99.030", "08.1", "Testolje, rå")],
      nutritionFixturesDir,
      impactFixturesDir,
      alreadyMappedEnv: new Set<string>(["ing-mvt-testolje"]),
      envProductById: new Map<string, string>([["ing-mvt-testolje", "Palm Oil"]]),
      priceEnabled: false,
    });
    expect(result.message).toContain("biodiversitet (very_high)");
    expect(result.message).not.toContain("biodiversitet (low)");
  });

  it("flagger eksisterende ingrediens med KUN review-hull som DELVIS, ikke OK (Codex P2)", async () => {
    // Testsalt finnes alt i korpuset (seedet), men mangler miljø/biodiversitet (no_suggestion). Selv om
    // ingenting hentes denne kjøringen MÅ den telles som «til manuell vurdering», ikke «OK».
    const candId = "cand-salt";
    await mkdir(path.join(baseDir, "work", candId), { recursive: true });
    await writeFile(
      path.join(baseDir, "candidates", `${candId}.json`),
      JSON.stringify({ ...CANDIDATE, id: candId, recipeId: "recipe-salt" }),
    );
    await writeFile(
      path.join(baseDir, "work", candId, "recipe.json"),
      JSON.stringify({
        ...RECIPE,
        id: "recipe-salt",
        slug: "salt",
        ingredients: [
          {
            ingredientId: "ing-testsalt",
            displayQuantity: 5,
            displayUnit: "g",
            canonicalQuantity: 5,
            canonicalUnit: "g",
          },
        ],
      }),
    );
    await writeFile(
      path.join(baseDir, "work", candId, "extract.json"),
      JSON.stringify({ ...EXTRACT, title: "Salt", ingredientLines: ["5 g testsalt"] }),
    );
    // Seed testsalt som alt-tilstede i ernærings-korpuset (→ nutrition already_present).
    await writeFile(
      path.join(nutritionFixturesDir, "acquired-selection.json"),
      JSON.stringify([
        {
          foodId: "99.050",
          ingredientId: "ing-mvt-testsalt",
          slug: "testsalt",
          canonicalName: "Testsalt",
          category: "annet",
          rationale: "test",
        },
      ]),
    );

    const result = await handleAcquireGaps(candId, baseDir, {
      ...NOTHING_KNOWN,
      dryRun: true,
      foods: [food("99.050", "13.1", "Testsalt, rå")],
      nutritionFixturesDir,
      impactFixturesDir,
      priceEnabled: false,
    });
    const line = result.message.split("\n").find((l) => l.includes("ing-testsalt")) ?? "";
    expect(line).toContain("DELVIS");
    expect(line).toContain("ing-mvt-testsalt");
    expect(line).not.toContain("full dekning");
    expect(result.message).toMatch(/trenger manuell vurdering/);
  });

  it("flagger IKKE velferd for kjent ikke-norsk meieri (denylisten er allerede avklart)", async () => {
    const result = await handleAcquireGaps(CANDIDATE.id, baseDir, {
      ...NOTHING_KNOWN,
      dryRun: true,
      foods: CATALOGUE,
      nutritionFixturesDir,
      impactFixturesDir,
      nonNorwegianDairy: new Set<string>(["ing-mvt-flote"]),
      priceEnabled: false,
    });
    const flote = result.message.split("\n").find((l) => l.includes("ing-flote")) ?? "";
    expect(flote).not.toContain("dyrevelferd");
  });

  it("matcher på det NORSKE ingrediens-navnet (slug), ikke den engelske kildelinjen", async () => {
    // Regresjon (ADR 0086-oppfølging): Wikibooks-ekstrakter er engelske. Matvaretabellen er norsk, så
    // den engelske linjen «2 avocados» traff aldri. Nå utledes søkenavnet av sluggen «ing-avokado» →
    // «avokado», som treffer «Avokado, rå» (diakritikk-folding i matcheren tar ascii ↔ aksent).
    const candId = "cand-avokado";
    await mkdir(path.join(baseDir, "work", candId), { recursive: true });
    await writeFile(
      path.join(baseDir, "candidates", `${candId}.json`),
      JSON.stringify({ ...CANDIDATE, id: candId, recipeId: "recipe-avokado" }),
    );
    await writeFile(
      path.join(baseDir, "work", candId, "recipe.json"),
      JSON.stringify({
        ...RECIPE,
        id: "recipe-avokado",
        slug: "avokado",
        ingredients: [{ ingredientId: "ing-avokado", displayQuantity: 2, displayUnit: "stk" }],
      }),
    );
    await writeFile(
      path.join(baseDir, "work", candId, "extract.json"),
      JSON.stringify({ ...EXTRACT, title: "Avokado", ingredientLines: ["2 avocados"] }),
    );

    const result = await handleAcquireGaps(candId, baseDir, {
      ...NOTHING_KNOWN,
      dryRun: true,
      foods: [food("06.avo", "6.2", "Avokado, rå")],
      nutritionFixturesDir,
      impactFixturesDir,
      priceEnabled: false,
    });
    // Kjernen i fiksen: ernæringen blir HENTET via det norske navnet (før traff den engelske linjen 0).
    // (Miljø/biodiversitet for avokado er en egen dekningssak – P&N mangler produktet – så raden er DELVIS.)
    const line = result.message.split("\n").find((l) => l.includes("ing-avokado")) ?? "";
    expect(line).toContain("ing-mvt-avokado");
    expect(line).toContain("ernæring");
  });

  it("avviser kjøring når kandidaten ikke er «deduped»", async () => {
    await writeFile(
      path.join(baseDir, "candidates", `${CANDIDATE.id}.json`),
      JSON.stringify({ ...CANDIDATE, status: "canonicalized" }),
    );
    const result = await run(true);
    expect(result.ok).toBe(false);
    expect(result.message).toContain("acquire-gaps kjøres på «deduped»");
  });

  // ---- Pris (Kassalapp) – BEST-EFFORT (ADR 0090): blokkerer ALDRI (ADR 0089) ----
  describe("pris (best-effort, ADR 0090)", () => {
    // En brokkoli-svar fra Kassalapp (søk-formen): 1 kg til 30 kr → 30 kr/kg (vektvare, ingen tetthet nødvendig).
    const brokkoliPrice = () =>
      new Response(
        JSON.stringify({
          data: [
            {
              name: "Brokkoli 1kg",
              current_price: 30,
              weight: 1,
              weight_unit: "kg",
              store: { name: "KIWI" },
            },
          ],
        }),
        { status: 200 },
      );
    function readPriceRows() {
      return JSON.parse(
        readFileSync(path.join(priceFixturesDir, "kassalapp-price-selection.json"), "utf8"),
      ) as unknown[];
    }
    /** Den kuraterte varen (pinnet strekkode) for brokkoli; de andre ingrediensene har ingen. */
    const BROKKOLI_MAPPING = [
      {
        ingredientId: "ing-mvt-brokkoli",
        ean: "7000000000001",
        search: "brokkoli",
        match: "brokkoli",
        note: "test",
      },
    ];
    /** Kjør med pris PÅ og injisert Kassalapp-fetch (ingen ekte nettverk). */
    function runWithPrice(
      over: {
        dryRun?: boolean;
        kassalappFetch?: typeof fetch;
        priceEnabled?: boolean;
        priceMapping?: typeof BROKKOLI_MAPPING;
      } = {},
    ) {
      return handleAcquireGaps(CANDIDATE.id, baseDir, {
        ...NOTHING_KNOWN,
        dryRun: over.dryRun ?? false,
        foods: CATALOGUE,
        nutritionFixturesDir,
        impactFixturesDir,
        priceEnabled: over.priceEnabled ?? true,
        kassalappToken: "test-token",
        ...(over.kassalappFetch ? { kassalappFetch: over.kassalappFetch } : {}),
        priceFixturesDir,
        priceMapping: over.priceMapping ?? BROKKOLI_MAPPING,
        alreadyPricedIds: new Set<string>(),
      });
    }

    it("ny ingrediens uten kuratert vare får INGEN pris: ingen søk, ingen rad, tydelig notat (#636)", async () => {
      const fetchImpl = vi.fn().mockResolvedValue(brokkoliPrice()) as unknown as typeof fetch;
      const result = await runWithPrice({
        dryRun: true,
        kassalappFetch: fetchImpl,
        priceMapping: [],
      });
      expect(result.ok).toBe(true);
      expect(fetchImpl as unknown as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
      expect(result.message).not.toContain("pris (");
      expect(result.message).toContain("ing-mvt-brokkoli har ingen kuratert vare");
      expect(readPriceRows()).toHaveLength(0);
      // Pris påvirker aldri gaten.
      expect(result.message).toMatch(/2 fullt hentet, 1 delvis.*1 til review/);
    });

    it("henter og rapporterer pris for den kuraterte varen (legges til radens dimensjoner)", async () => {
      // Dry-run: ernærings-skriving krever fulle konstituenter, men pris-STIEN testes uavhengig –
      // den faktiske prisrad-skrivingen er grundig dekket i acquireRunner.test.ts (injisert fetch).
      const fetchImpl = vi.fn().mockResolvedValue(brokkoliPrice()) as unknown as typeof fetch;
      const result = await runWithPrice({ dryRun: true, kassalappFetch: fetchImpl });
      expect(result.ok).toBe(true);
      const brokkoli = result.message.split("\n").find((l) => l.includes("ing-brokkoli")) ?? "";
      expect(brokkoli).toContain("pris (30 kr/kg)");
      // Dry-run skriver INGEN prisrad.
      expect(readPriceRows()).toHaveLength(0);
      // Pris endrer ikke kjernedekningen (brokkoli forblir HENTET, ikke nedgradert/review).
      expect(brokkoli).toContain("HENTET");
      expect(result.message).toMatch(/2 fullt hentet, 1 delvis.*1 til review/);
    });

    it("uten nøkkel/deaktivert: pris hoppes over UTEN nettverkskall, og blokkerer ikke (rapporterer best-effort)", async () => {
      const fetchImpl = vi.fn() as unknown as typeof fetch;
      const result = await handleAcquireGaps(CANDIDATE.id, baseDir, {
        ...NOTHING_KNOWN,
        dryRun: true,
        foods: CATALOGUE,
        nutritionFixturesDir,
        impactFixturesDir,
        priceEnabled: false,
        kassalappFetch: fetchImpl,
        priceFixturesDir,
        alreadyPricedIds: new Set<string>(),
      });
      expect(result.ok).toBe(true);
      expect(fetchImpl as unknown as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
      expect(result.message).not.toContain("pris (");
      expect(result.message).toContain("Pris (Kassalapp): hoppet over");
      // Dekningstall uendret (samme som uten pris): pris teller ALDRI som review/park.
      expect(result.message).toMatch(/2 fullt hentet, 1 delvis.*1 til review/);
    });

    it("ingen produkt-treff → skadefritt hopp, IKKE needsReview/park, og dekningen er uendret", async () => {
      // Kassalapp returnerer tomt for alt → no_match for hver ingrediens. Må ikke endre outcome.
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ data: [] }), { status: 200 }),
        ) as unknown as typeof fetch;
      const result = await runWithPrice({ dryRun: true, kassalappFetch: fetchImpl });
      expect(result.ok).toBe(true);
      expect(result.message).not.toContain("pris (");
      // Pris-hopp rapporteres som ikke-blokkerende notat, ikke som «trenger manuell vurdering».
      expect(result.message).toContain("Pris (Kassalapp) ikke hentet");
      // Brokkoli forblir HENTET (full kjernedekning) – ikke nedgradert av manglende pris.
      const brokkoli = result.message.split("\n").find((l) => l.includes("ing-brokkoli")) ?? "";
      expect(brokkoli).toContain("HENTET");
      expect(brokkoli).not.toContain("manuell vurdering");
      // Samme dekningsfordeling som uten pris (pris påvirker ALDRI gaten).
      expect(result.message).toMatch(/2 fullt hentet, 1 delvis.*1 til review/);
    });

    it("Kassalapp-API-feil (429) → skadefritt hopp, kaster ikke og blokkerer ikke", async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(
          new Response("nope", { status: 429, statusText: "Too Many Requests" }),
        ) as unknown as typeof fetch;
      const result = await runWithPrice({ dryRun: true, kassalappFetch: fetchImpl });
      expect(result.ok).toBe(true);
      expect(result.message).not.toContain("pris (");
      expect(result.message).toContain("Pris (Kassalapp) ikke hentet");
      // Dekningen er uendret – API-feilen påvirker ikke kjerne-outcome/review.
      expect(result.message).toMatch(/2 fullt hentet, 1 delvis.*1 til review/);
    });

    it("allerede priset ingrediens hoppes over (ingen duplikat-rad)", async () => {
      const fetchImpl = vi.fn().mockResolvedValue(brokkoliPrice()) as unknown as typeof fetch;
      const result = await handleAcquireGaps(CANDIDATE.id, baseDir, {
        ...NOTHING_KNOWN,
        dryRun: true,
        foods: CATALOGUE,
        nutritionFixturesDir,
        impactFixturesDir,
        priceEnabled: true,
        kassalappToken: "test-token",
        kassalappFetch: fetchImpl,
        priceFixturesDir,
        alreadyPricedIds: new Set<string>(["ing-mvt-brokkoli"]),
      });
      const brokkoli = result.message.split("\n").find((l) => l.includes("ing-brokkoli")) ?? "";
      expect(brokkoli).not.toContain("pris (");
    });
  });
});
