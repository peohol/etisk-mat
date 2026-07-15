import { describe, expect, it } from "vitest";
import {
  buildGapFillReviewItems,
  buildNutritionGapPointers,
  gapKey,
  type AgentGapFillEntry,
} from "./agent-gap-fill-suggestions";

function priceEntry(overrides: Partial<AgentGapFillEntry> = {}): AgentGapFillEntry {
  return {
    key: "ing-mvt-ingefar__price",
    ingredientId: "ing-mvt-ingefar",
    ingredientName: "Ingefær",
    dimension: "price",
    lookupKey: "ingefær",
    confidence: 0.7,
    rationale: "…",
    provenanceRunId: "run-1",
    acquisition: { dimension: "price", status: "acquired", nokPerKg: 89, productName: "Ingefær" },
    ...overrides,
  };
}

function envEntry(overrides: Partial<AgentGapFillEntry> = {}): AgentGapFillEntry {
  return {
    key: "ing-kikerter__environment",
    ingredientId: "ing-kikerter",
    ingredientName: "Kikerter",
    dimension: "environment",
    lookupKey: "kikerter",
    confidence: 0.6,
    rationale: "…",
    provenanceRunId: "run-2",
    acquisition: { dimension: "environment", status: "acquired", product: "Other Pulses" },
    ...overrides,
  };
}

describe("buildGapFillReviewItems", () => {
  it("viser pris + miljø i klartekst, uten sjargong eller kommandoer", () => {
    const items = buildGapFillReviewItems([priceEntry(), envEntry()]);
    expect(items).toHaveLength(2);
    const price = items.find((i) => i.dimension === "price")!;
    expect(price.problem).toBe("«Ingefær» mangler pris.");
    expect(price.found).toContain("89 kr/kg");
    expect(price.found).not.toContain("typisk"); // uten bånd: bare hovedtallet
    const env = items.find((i) => i.dimension === "environment")!;
    expect(env.problem).toBe("«Kikerter» mangler klima- og miljøtall.");
    // Ingen interne begreper i klartekst-visningen.
    const blob = JSON.stringify(items);
    for (const jargon of ["Other Pulses", "P&N", "lookupKey", "acquire", "pnpm", "fixture"]) {
      expect(blob).not.toContain(jargon);
    }
  });

  it("viser «typisk spenn» i klartekst når prisforslaget har et bånd (ADR 0080)", () => {
    const items = buildGapFillReviewItems([
      priceEntry({
        acquisition: {
          dimension: "price",
          status: "acquired",
          nokPerKg: 21.9,
          nokPerKgLow: 21.9,
          nokPerKgHigh: 30,
          bandSampleSize: 4,
          productName: "Hasat Bulgur 1kg",
        },
      }),
    ]);
    const price = items.find((i) => i.dimension === "price")!;
    expect(price.found).toContain("21.9 kr/kg");
    expect(price.found).toContain("typisk 21.9–30 kr/kg");
  });

  it("skjuler forslag som allerede er lagt inn (godkjent)", () => {
    const approved = new Set([gapKey("ing-mvt-ingefar", "price")]);
    const items = buildGapFillReviewItems([priceEntry(), envEntry()], approved);
    expect(items.map((i) => i.dimension)).toEqual(["environment"]);
  });

  it("skjuler forslag admin har valgt bort (dismissed)", () => {
    const dismissed = new Set([gapKey("ing-kikerter", "environment")]);
    const items = buildGapFillReviewItems([priceEntry(), envEntry()], new Set(), dismissed);
    expect(items.map((i) => i.dimension)).toEqual(["price"]);
  });

  it("viser dyrevelferd i klartekst når kildedyret er kjent", () => {
    const welfare = priceEntry({
      dimension: "welfare",
      key: "ing-kjernemelk__welfare",
      ingredientId: "ing-kjernemelk",
      ingredientName: "Kjernemelk",
      lookupKey: "melkeku",
      acquisition: { dimension: "welfare" },
    });
    const items = buildGapFillReviewItems([welfare]);
    expect(items).toHaveLength(1);
    expect(items[0]!.dimension).toBe("welfare");
    expect(items[0]!.what).toBe("Dyrevelferd");
    expect(items[0]!.problem).toBe("«Kjernemelk» mangler dyrevelferd.");
    expect(items[0]!.found).toContain("ku");
    // Ingen rå kildedyr-kode i klartekst.
    expect(JSON.stringify(items)).not.toContain("melkeku");
  });

  it("skjuler et velferdsforslag for en ikke-kvalifisert ingrediens (samme vakter som godkjenningen)", () => {
    const welfare = priceEntry({
      dimension: "welfare",
      key: "ing-mvt-parmesan__welfare",
      ingredientId: "ing-mvt-parmesan",
      ingredientName: "Parmesan",
      lookupKey: "melkeku",
      acquisition: { dimension: "welfare" },
    });
    // Kildedyret er gyldig (melkeku), men ingrediensen er ikke i det kvalifiserte settet → skjules.
    const eligible = new Set(["ing-kjernemelk"]);
    expect(buildGapFillReviewItems([welfare], new Set(), new Set(), eligible)).toHaveLength(0);
    // Uten et eligible-sett (tester/statisk) filtreres det ikke bort.
    expect(buildGapFillReviewItems([welfare])).toHaveLength(1);
  });

  it("hopper over et velferdsforslag med ukjent/usikkert kildedyr", () => {
    const bad = priceEntry({
      dimension: "welfare",
      key: "x__welfare",
      lookupKey: "struts",
      acquisition: { dimension: "welfare" },
    });
    expect(buildGapFillReviewItems([bad])).toHaveLength(0);
  });

  it("holder næring UTE av ett-klikks-lista (håndteres via datalån)", () => {
    const nutrition = priceEntry({ dimension: "nutrition", key: "x__nutrition" });
    expect(buildGapFillReviewItems([nutrition])).toHaveLength(0);
  });

  it("skjuler et godkjent kildedyr (dyrevelferd finnes live)", () => {
    const welfare = priceEntry({
      dimension: "welfare",
      key: "ing-kjernemelk__welfare",
      ingredientId: "ing-kjernemelk",
      lookupKey: "melkeku",
      acquisition: { dimension: "welfare" },
    });
    const approved = new Set([gapKey("ing-kjernemelk", "welfare")]);
    expect(buildGapFillReviewItems([welfare], approved)).toHaveLength(0);
  });

  it("hopper over et prisforslag uten et kr/kg-tall", () => {
    const noPrice = priceEntry({ acquisition: { dimension: "price", status: "no_match" } });
    expect(buildGapFillReviewItems([noPrice])).toHaveLength(0);
  });

  it("skjuler et forslag der verdien allerede fantes i snapshotet (already_present)", () => {
    // Verdien finnes i det committede snapshotet → intet hull; å vise «mangler pris» ville vært falskt.
    const covered = priceEntry({
      acquisition: { dimension: "price", status: "already_present", nokPerKg: 82.22 },
    });
    expect(buildGapFillReviewItems([covered])).toHaveLength(0);
    const coveredEnv = envEntry({
      acquisition: { dimension: "environment", status: "already_present", product: "Other Pulses" },
    });
    expect(buildGapFillReviewItems([coveredEnv])).toHaveLength(0);
  });

  it("skjuler et forslag der dataen finnes LIVE nå (coveredKeys), selv om bundlen sa «mangler» (ADR 0176)", () => {
    // Dekningsnøkkelen kommer fra ingredienssidens egne signaler: dataen kan ha kommet til ETTER at
    // forslaget ble bakt (statusen i bundlen er da foreldet), og admin skal aldri se «mangler …» da.
    const covered = new Set([gapKey("ing-mvt-ingefar", "price")]);
    const items = buildGapFillReviewItems(
      [priceEntry(), envEntry()],
      new Set(),
      new Set(),
      undefined,
      covered,
    );
    expect(items.map((i) => i.dimension)).toEqual(["environment"]);
  });
});

function nutritionEntry(overrides: Partial<AgentGapFillEntry> = {}): AgentGapFillEntry {
  return {
    key: "ing-kesam__nutrition",
    ingredientId: "ing-kesam",
    ingredientName: "Kesam",
    dimension: "nutrition",
    lookupKey: "kesam",
    confidence: 0.6,
    rationale: "…",
    provenanceRunId: "run-3",
    acquisition: {
      dimension: "nutrition",
      status: "acquired",
      match: { ingredientId: "ing-mvt-kvarg", foodName: "Kvarg, mager" },
    },
    ...overrides,
  };
}

describe("buildNutritionGapPointers", () => {
  it("peker nærings-hull til datalån i klartekst, med et lignende-hint", () => {
    const pointers = buildNutritionGapPointers([nutritionEntry(), priceEntry()]);
    expect(pointers).toHaveLength(1);
    expect(pointers[0]!.problem).toBe("«Kesam» mangler næringsinnhold.");
    expect(pointers[0]!.explanation).toContain("låne");
    expect(pointers[0]!.suggestedSimilar).toBe("Kvarg, mager");
    // Ingen sjargong/id-er/kommandoer.
    const blob = JSON.stringify(pointers);
    for (const jargon of ["ing-mvt", "lookupKey", "acquire", "pnpm", "borrow", "enter_data"]) {
      expect(blob).not.toContain(jargon);
    }
  });

  it("skjuler et nærings-hull som allerede er løst (næringslån finnes) eller valgt bort", () => {
    const approved = new Set([gapKey("ing-kesam", "nutrition")]);
    expect(buildNutritionGapPointers([nutritionEntry()], approved)).toHaveLength(0);
    const dismissed = new Set([gapKey("ing-kesam", "nutrition")]);
    expect(buildNutritionGapPointers([nutritionEntry()], new Set(), dismissed)).toHaveLength(0);
  });

  it("skjuler et nærings-hull der ingrediensen allerede var i korpuset (already_present, id-treff)", () => {
    const covered = nutritionEntry({
      acquisition: {
        dimension: "nutrition",
        status: "already_present",
        match: { ingredientId: "ing-kesam", foodName: "Kesam" },
      },
    });
    expect(buildNutritionGapPointers([covered])).toHaveLength(0);
    // already_present for en ANNEN ingrediens dekker IKKE hullet – forslaget vises fortsatt.
    const otherId = nutritionEntry({
      acquisition: {
        dimension: "nutrition",
        status: "already_present",
        match: { ingredientId: "ing-mvt-kvarg", foodName: "Kvarg, mager" },
      },
    });
    expect(buildNutritionGapPointers([otherId])).toHaveLength(1);
  });

  it("utelater lignende-hintet når systemet ikke fant et treff", () => {
    const pointers = buildNutritionGapPointers([
      nutritionEntry({ acquisition: { dimension: "nutrition", status: "no_match" } }),
    ]);
    expect(pointers).toHaveLength(1);
    expect(pointers[0]!.suggestedSimilar).toBeUndefined();
  });

  it("skjuler et nærings-hull der næring finnes LIVE nå (coveredKeys) – f.eks. egne Matvaretabellen-tall (ADR 0176)", () => {
    // Bug-scenariet: en ingrediens («Yoghurt naturell») fikk egne Matvaretabellen-tall ETTER at det gamle
    // datalån-forslaget ble bakt. Bundlen sier fortsatt «mangler næring» (status «ambiguous»), men den
    // live dekningsnøkkelen speiler ingredienssiden og skjuler den foreldede pekeren.
    const stale = nutritionEntry({
      acquisition: { dimension: "nutrition", status: "ambiguous" },
    });
    const covered = new Set([gapKey("ing-kesam", "nutrition")]);
    expect(buildNutritionGapPointers([stale], new Set(), new Set(), covered)).toHaveLength(0);
    // Uten dekningsnøkkelen (dataen finnes ikke) vises pekeren fortsatt.
    expect(buildNutritionGapPointers([stale])).toHaveLength(1);
  });
});
