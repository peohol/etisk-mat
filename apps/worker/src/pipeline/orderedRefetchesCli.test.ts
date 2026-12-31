import { existsSync } from "node:fs";
import type * as FsPromises from "node:fs/promises";
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  refetchOrderId,
  Recipe,
  RecipeReviewDecision,
  ReviewResolution,
  type RecipeCandidateStatus,
} from "@etisk-mat/domain";
import { handleApplyRecipeReviews, staticDecisionsPort } from "./applyRecipeReviewsCli";
import { handleApplyReviewIssues, staticResolutionsPort } from "./applyReviewIssuesCli";
import { loadCandidate, loadReviewIssues } from "./fileStores";
import { handleOrderedRefetches, type OrderedRefetchesOptions } from "./orderedRefetchesCli";
import { handleSubmit, type SubmitStep } from "./pipelineCli";

/** Lar en test avbryte arbeidet etter et gitt antall skrivinger og slettinger. */
const fileOps = vi.hoisted(() => ({ left: Infinity }));
vi.mock("node:fs/promises", async (importOriginal) => {
  const fs = await importOriginal<typeof FsPromises>();
  const step = () => {
    if (fileOps.left <= 0) throw new Error("avbrutt");
    fileOps.left -= 1;
  };
  return {
    ...fs,
    writeFile: async (...args: Parameters<typeof fs.writeFile>) => {
      step();
      return fs.writeFile(...args);
    },
    rm: async (...args: Parameters<typeof fs.rm>) => {
      step();
      return fs.rm(...args);
    },
  };
});

const FETCHED = "2026-06-17T08:00:00.000Z";
const DECIDED = "2026-08-01T08:00:00.000Z";
const ORDERED = "2026-12-26T09:00:00.000Z";
const NOW = "2026-12-26T10:00:00.000Z";
const URL = "https://en.wikibooks.org/wiki/Cookbook:Mashed_Potatoes";
const OLD_TEXT = "For every pound of potatoes, mix in butter.";
const NEW_TEXT = "Yields 4 servings. Potatoes and salt to taste. Boil the potatoes.";

const ID = "c1";
const RECIPE_FILE = "recipes/recipe-potetmos.json";

const RECIPE = {
  id: "recipe-potetmos",
  title: "Potetmos",
  slug: "potetmos",
  categories: { meals: ["middag"], servingRoles: ["tilbehor"], dishTypes: [] },
  servings: 2,
  servingsNotInSource: true,
  portions: {
    source: {},
    review: {
      servings: 2,
      reason: "Vanlig porsjon.",
      certainty: "middels",
      reference: "portion-reference@1.0.0",
    },
  },
  ingredients: [{ ingredientId: "ing-smor", unspecifiedQuantity: true, note: "etter smak" }],
  steps: ["Kok potetene."],
  source: {
    id: "srcmeta-potetmos",
    sourceType: "other",
    title: "x",
    url: URL,
    retrievedAt: FETCHED,
  },
  status: "published",
  createdAt: FETCHED,
  updatedAt: FETCHED,
};

let baseDir: string;

async function writeJson(rel: string, value: unknown) {
  const file = path.join(baseDir, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, typeof value === "string" ? value : JSON.stringify(value), "utf8");
}
const read = (rel: string) => readFile(path.join(baseDir, rel), "utf8");
const readRecipe = async () =>
  Recipe.parse((JSON.parse(await read(RECIPE_FILE)) as { recipe: unknown }).recipe);

const addCandidate = (status: RecipeCandidateStatus = "published", sourceUrl = URL) =>
  writeJson(`candidates/${ID}.json`, {
    id: ID,
    status,
    sourceRecordId: "src-wikibooks-cookbook",
    sourceUrl,
    fingerprint: "url:en.wikibooks.org/wiki/cookbook:mashed_potatoes",
    recipeId: RECIPE.id,
    sourceTitle: "Cookbook:Mashed Potatoes",
    provenanceRunIds: [],
    discoveredAt: FETCHED,
    statusChangedAt: FETCHED,
  });

/** Kilden: `null` = siden finnes ikke. */
function source(text: string | null) {
  const calls: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/robots.txt")) return new Response("User-agent: *\nDisallow: /w/\n");
    if (url.includes("Potato_Puree")) return new Response("En annen side.");
    return text === null ? new Response("", { status: 404 }) : new Response(text);
  }) as typeof fetch;
  return { fetchImpl, calls };
}

const order = (text: string | null, options: Partial<OrderedRefetchesOptions> = {}) =>
  handleOrderedRefetches(baseDir, {
    orders: {
      listSince: async () => [{ candidateId: refetchOrderId(ID), requestedAt: ORDERED }],
    },
    now: () => new Date(NOW),
    sleepImpl: async () => {},
    fetchImpl: source(text).fetchImpl,
    ...options,
  });

async function answer(step: SubmitStep, response?: unknown) {
  if (response !== undefined) await writeJson(`work/${ID}/${step}.response.json`, response);
  return handleSubmit(ID, step, baseDir, {
    now: () => new Date(NOW),
    dbOverlay: null,
    canonicalIngredients: [{ id: "ing-potet", canonicalName: "Potet" }],
  });
}

const EXTRACT = {
  title: "Mashed Potatoes",
  language: "en",
  ingredientLines: ["Potatoes to taste"],
  steps: ["Boil the potatoes."],
  servings: 4,
  servingsText: "Yields 4 servings",
  sourceUrl: URL,
};
/** Modellen finner på en ny id og adresse; pipelinen skal beholde de vi har. */
const STANDARDIZED = {
  ...RECIPE,
  id: "recipe-kremet-potetmos",
  title: "Kremet potetmos",
  slug: "kremet-potetmos",
  categories: { meals: [], servingRoles: ["hovedrett"], dishTypes: [] },
  servings: 4,
  servingsNotInSource: undefined,
  ingredients: [
    {
      ingredientId: "ing-potet",
      unspecifiedQuantity: true,
      note: "etter smak",
      sourceLines: ["Potatoes to taste"],
    },
  ],
  status: "draft",
};
const UNIQUE = { decision: "unique", reasoning: "Ingen lik rett.", confidence: 0.9 };

beforeEach(async () => {
  baseDir = await mkdtemp(path.join(tmpdir(), "ordered-refetches-"));
  await addCandidate();
  await writeJson(`work/${ID}/source.txt`, `${OLD_TEXT}\n`);
  await writeJson(`work/${ID}/extract.response.json`, { title: "gammelt svar" });
  await writeJson(RECIPE_FILE, {
    recipe: RECIPE,
    sourceIngredientLines: ["Butter"],
    candidateId: ID,
  });
  await writeJson(`scores/${ID}.json`, { candidateId: ID, scores: [] });
  await writeJson(`steps/${ID}.json`, { candidateId: ID });
  await writeJson(`instructions/${ID}.json`, { candidateId: ID, instructions: [] });
});

describe("handleOrderedRefetches", () => {
  it("leser den nye teksten på nytt med samme id, og lar dagens versjon stå til den nye er lest ferdig", async () => {
    const before = await read(RECIPE_FILE);
    expect((await order(NEW_TEXT)).message).toContain("ny tekst hentet");
    expect(await loadCandidate(baseDir, ID)).toMatchObject({
      status: "prefiltered",
      recipeId: "recipe-potetmos",
      discoveredAt: FETCHED,
      sourceRefetchedAt: NOW,
    });
    expect(await read(`work/${ID}/extract.prompt.md`)).toContain(NEW_TEXT);
    // Et gammelt svar kan aldri leveres for den nye teksten.
    expect((await answer("extract")).message).toContain("Svar-filen mangler");

    expect((await answer("extract", EXTRACT)).ok).toBe(true);
    expect((await answer("standardize", STANDARDIZED)).ok).toBe(true);
    expect(await read(RECIPE_FILE)).toBe(before);
    expect(existsSync(path.join(baseDir, `steps/${ID}.json`))).toBe(true);

    // Oppskriften sammenlignes ikke med seg selv.
    expect(await read(`work/${ID}/dedup.comparables.json`)).toBe("[]\n");
    expect((await answer("dedup", UNIQUE)).ok).toBe(true);
    const recipe = await readRecipe();
    expect(recipe).toMatchObject({
      id: "recipe-potetmos",
      slug: "potetmos",
      title: "Kremet potetmos",
      // Kategoriene som alt er vurdert, står (#825).
      categories: RECIPE.categories,
      servings: 4,
      createdAt: FETCHED,
      source: { id: "srcmeta-potetmos", retrievedAt: NOW },
    });
    expect(recipe.servingsNotInSource).toBeUndefined();
    // Vurderingen av porsjonene følger med, og kildens nye ord står ved siden av.
    expect(recipe.portions?.review).toEqual(RECIPE.portions.review);
    expect(recipe.portions?.source).toMatchObject({ servings: 4 });
    for (const rel of ["scores", "steps", "instructions"]) {
      expect(existsSync(path.join(baseDir, rel, `${ID}.json`))).toBe(false);
    }
  });

  it("bruker ikke løsninger eller beslutninger fra før den nye hentingen", async () => {
    await order(NEW_TEXT);
    await answer("extract", EXTRACT);
    await answer("standardize", STANDARDIZED);
    await answer("dedup", UNIQUE);
    await answer("canonicalize", {
      decisions: [
        {
          recipeIngredientId: "ing-potet",
          decision: "match_existing",
          canonicalIngredientId: "ing-potet",
          mergeConfidence: 0.95,
          mergeReason: "Samme råvare.",
        },
      ],
    });
    // Alle linjer er uten mengde: rett til vurdering, med ett problem per linje.
    await answer("evidence");
    expect((await loadCandidate(baseDir, ID)).status).toBe("needs_review");
    const [issue] = await loadReviewIssues(baseDir, ID);
    expect(issue?.context).toMatchObject({ reopenedAt: NOW });

    const resolution = (updatedAt: string) =>
      staticResolutionsPort([
        ReviewResolution.parse({
          id: "r1",
          issueId: issue!.id,
          action: "accept_unspecified",
          structuredPayload: { rule: "salt_og_krydder", gramPerServing: 0 },
          createdAt: updatedAt,
          updatedAt,
        }),
      ]);
    const applied = await handleApplyReviewIssues(baseDir, { resolutions: resolution(DECIDED) });
    expect(applied.message).toContain("Sum: 0 anvendt");

    const decision = (updatedAt: string) =>
      staticDecisionsPort([
        RecipeReviewDecision.parse({
          id: "d1",
          candidateId: ID,
          decision: "rejected",
          createdAt: updatedAt,
          updatedAt,
        }),
      ]);
    await handleApplyRecipeReviews(baseDir, { decisions: decision(DECIDED) });
    expect((await loadCandidate(baseDir, ID)).status).toBe("needs_review");
    // En ny beslutning gjelder.
    await handleApplyRecipeReviews(baseDir, { decisions: decision("2026-12-27T08:00:00.000Z") });
    expect((await loadCandidate(baseDir, ID)).status).toBe("rejected");
  });

  it("beholder en godkjent pakkevekt når linjen er ordrett den samme (#985)", async () => {
    const bag = {
      ingredientId: "ing-potet",
      displayQuantity: 1,
      displayUnit: "stk",
      countedUnit: "pose",
      sourceLines: ["1 bag potatoes"],
    };
    const weight = {
      canonicalQuantity: 900,
      canonicalUnit: "g",
      note: "vanlig norsk pose, 900 g",
    };
    const readWith = async (
      ingredientLines: string[],
      previous: object[] = [{ ...bag, ...weight }],
    ) => {
      await addCandidate();
      await writeJson(`work/${ID}/source.txt`, `${OLD_TEXT}\n`);
      await writeJson(RECIPE_FILE, {
        recipe: { ...RECIPE, ingredients: previous },
        sourceIngredientLines: bag.sourceLines,
        candidateId: ID,
      });
      await order(`Yields 4 servings. ${ingredientLines.join(". ")}. Boil the potatoes.`);
      await answer("extract", { ...EXTRACT, ingredientLines });
      // Modellen gir først en egen id; vekten kobles på etter kanoniseringen.
      const ingredients = [{ ...bag, ingredientId: "ing-poteter", sourceLines: ingredientLines }];
      await answer("standardize", { ...STANDARDIZED, ingredients });
      expect((await answer("dedup", UNIQUE)).ok).toBe(true);
      const canonicalized = await answer("canonicalize", {
        decisions: [
          {
            recipeIngredientId: "ing-poteter",
            decision: "match_existing",
            canonicalIngredientId: "ing-potet",
            mergeConfidence: 0.95,
            mergeReason: "Samme råvare.",
          },
        ],
      });
      expect(canonicalized.ok).toBe(true);
      return (await readRecipe()).ingredients[0];
    };
    expect(await readWith(["1 bag potatoes"])).toMatchObject(weight);
    expect((await readWith(["1 bag new potatoes"]))?.canonicalQuantity).toBeUndefined();
    // Sto linjen to ganger, er det uklart hvilken av dem vekten gjaldt.
    const twice = await readWith(["1 bag potatoes"], [{ ...bag, ...weight }, bag]);
    expect(twice?.canonicalQuantity).toBeUndefined();
  });

  it("forkaster ikke en oppskrift vi har når den nye siden ikke er en oppskrift eller ligner en annen rett", async () => {
    const before = await read(RECIPE_FILE);
    await order(NEW_TEXT);
    await writeJson("recipes/recipe-annen.json", {
      recipe: { ...RECIPE, id: "recipe-annen", slug: "annen" },
      sourceIngredientLines: ["Potatoes"],
      candidateId: "c2",
    });
    const noRecipe = await answer("extract", { error: "ingen komplett oppskrift funnet" });
    expect(noRecipe.ok).toBe(false);
    expect(await loadCandidate(baseDir, ID)).toMatchObject({
      status: "prefiltered",
      lastError: expect.stringContaining("forkastes ikke"),
    });

    await answer("extract", EXTRACT);
    await answer("standardize", STANDARDIZED);
    const duplicate = await answer("dedup", {
      decision: "duplicate",
      duplicateOfRecipeId: "recipe-annen",
      reasoning: "Lik rett.",
      confidence: 0.9,
    });
    expect(duplicate.ok).toBe(false);
    expect(await loadCandidate(baseDir, ID)).toMatchObject({
      status: "parsed",
      lastError: expect.stringContaining("forkastes ikke"),
    });
    expect(await readdir(path.join(baseDir, "rejected"))).toEqual([]);
    expect(await read(RECIPE_FILE)).toBe(before);
  });

  it("endrer bare tidspunktet for sjekken når siden er uendret, borte eller flyttet, og én gang per bestilling", async () => {
    for (const [text, expected] of [
      [OLD_TEXT, "uendret siden sist"],
      [null, "siden finnes ikke"],
      ["#REDIRECT [[Cookbook:Potato Puree]]", "peker videre til en annen side"],
    ] as const) {
      await addCandidate();
      expect((await order(text)).message).toContain(expected);
      const candidate = await loadCandidate(baseDir, ID);
      expect(candidate).toMatchObject({ status: "published", sourceCheckedAt: NOW });
      expect(candidate.sourceRefetchedAt).toBeUndefined();
      expect(await read(`work/${ID}/source.txt`)).toBe(`${OLD_TEXT}\n`);

      const again = source(NEW_TEXT);
      await order(NEW_TEXT, { fetchImpl: again.fetchImpl });
      expect(again.calls).toEqual([]);
    }
  });

  it("leser en uendret side på nytt når bestillingen sier det, én gang per bestilling (#862)", async () => {
    const reread = {
      orders: {
        listSince: async () => [{ candidateId: refetchOrderId(ID, true), requestedAt: ORDERED }],
      },
    };
    await addCandidate("blocked_on_ingredients");
    expect((await order(OLD_TEXT, reread)).message).toContain("uendret, og leses på nytt");
    expect(await loadCandidate(baseDir, ID)).toMatchObject({
      status: "prefiltered",
      sourceRefetchedAt: NOW,
      sourceCheckedAt: NOW,
    });
    expect((await answer("extract")).message).toContain("Svar-filen mangler");
    expect((await order(OLD_TEXT, reread)).message).toContain("Ingen bestilte oppskrifter");

    // En nyere, vanlig bestilling gjelder foran, og en side som er borte, endrer fortsatt ingenting.
    await addCandidate();
    const later = [
      ...(await reread.orders.listSince()),
      {
        candidateId: refetchOrderId(ID),
        requestedAt: new Date(Date.parse(ORDERED) + 1000).toISOString(),
      },
    ];
    const both = { orders: { listSince: async () => later } };
    expect((await order(OLD_TEXT, both)).message).toContain("uendret siden sist");
    await addCandidate();
    expect((await order(null, reread)).message).toContain("siden finnes ikke");
    expect((await loadCandidate(baseDir, ID)).status).toBe("published");
  });

  it("henter ingenting i tørrkjøring, uten bestilling, for en forkastet oppskrift eller fra andre kilder", async () => {
    const { fetchImpl, calls } = source(NEW_TEXT);
    expect((await order(NEW_TEXT, { fetchImpl, dryRun: true })).message).toContain("Ville hentet");
    // En vanlig bestilling av samme oppskrift er ikke en bestilling av ny henting.
    await order(NEW_TEXT, {
      fetchImpl,
      orders: { listSince: async () => [{ candidateId: ID, requestedAt: ORDERED }] },
    });
    await addCandidate("rejected");
    expect((await order(NEW_TEXT, { fetchImpl })).message).toContain("HOPPET OVER");
    await addCandidate("published", "https://www.example.com/potetmos");
    expect((await order(NEW_TEXT, { fetchImpl })).message).toContain("HOPPET OVER");
    expect(calls).toEqual([]);
  });

  it("tar den nye teksten i bruk ved neste forsøk, uansett hvor byttet ble avbrutt", async () => {
    // Stans etter 0, 1, 2 … filer skrevet eller slettet i byttet, til det går helt gjennom.
    let interrupted = 0;
    for (let stopAfter = 0; ; stopAfter += 1) {
      await addCandidate();
      await writeJson(`work/${ID}/source.txt`, `${OLD_TEXT}\n`);
      fileOps.left = stopAfter;
      const first = await order(NEW_TEXT).catch((error: Error) => error.message);
      fileOps.left = Infinity;
      if (typeof first !== "string") break;
      expect(first).toBe("avbrutt");
      interrupted += 1;

      expect((await order(NEW_TEXT)).message).toContain("ny tekst hentet");
      expect(await loadCandidate(baseDir, ID)).toMatchObject({
        status: "prefiltered",
        sourceRefetchedAt: NOW,
        sourceCheckedAt: NOW,
      });
      expect(await read(`work/${ID}/source.txt`)).toContain(NEW_TEXT);
      expect(await read(`work/${ID}/extract.prompt.md`)).toContain(NEW_TEXT);
      expect(existsSync(path.join(baseDir, `work/${ID}/extract.response.json`))).toBe(false);
    }
    expect(interrupted).toBe(6);
  });

  describe("eierens egne oppskrifter (#978)", () => {
    const OWN_URL = "https://www.etiskmat.no/egne-oppskrifter/potetmos";
    const own = async (becomes: string, sourceRecordId = "src-etisk-mat-egne-oppskrifter") => {
      await writeJson(`candidates/${ID}.json`, {
        ...(await loadCandidate(baseDir, ID)),
        sourceRecordId,
        sourceUrl: OWN_URL,
        fingerprint: "url:etiskmat.no/egne-oppskrifter/potetmos",
      });
      await writeJson(`own-recipes/${ID}.json`, {
        candidateId: ID,
        originalText: ["Potetmos", "* Smør"],
        answers: [
          {
            statedOn: "2026-12-29",
            reference: "Svar i saken",
            quote: "jeg bruker 50 g smør",
            changes: [{ line: "* Smør", becomes: [becomes] }],
          },
        ],
      });
      return source(null);
    };

    it("leser teksten på nytt med eierens svar, uten å hente noe fra nettet", async () => {
      const { fetchImpl, calls } = await own("* 50 g smør");
      expect((await order(null, { fetchImpl })).message).toContain("ny tekst hentet");
      expect(await read(`work/${ID}/source.txt`)).toBe("Potetmos\n* 50 g smør\n");
      expect(await loadCandidate(baseDir, ID)).toMatchObject({
        status: "prefiltered",
        sourceRefetchedAt: NOW,
        sourceCheckedAt: NOW,
      });
      expect((await order(null, { fetchImpl })).message).toContain("Ingen bestilte oppskrifter");
      expect(calls).toEqual([]);
    });

    it("stopper når tallet ikke står i svaret, eller oppskriften ikke er eierens egen", async () => {
      const before = await read(`work/${ID}/source.txt`);
      await own("* 60 g smør");
      expect((await order(null)).message).toContain("kan ikke brukes");
      await own("* 50 g smør", "src-wikibooks-cookbook");
      expect((await order(null)).message).toContain("Bare eierens egne oppskrifter");
      expect(await read(`work/${ID}/source.txt`)).toBe(before);
      expect((await loadCandidate(baseDir, ID)).status).toBe("published");
    });
  });

  it("kvitterer ikke ut et avbrutt bytte når siden er borte ved neste forsøk", async () => {
    await writeJson(`candidates/${ID}.json`, {
      ...(await loadCandidate(baseDir, ID)),
      status: "prefiltered",
      sourceRefetchedAt: NOW,
    });
    expect((await order(null)).message).toContain("Et tidligere bytte ble avbrutt");
    expect((await loadCandidate(baseDir, ID)).sourceCheckedAt).toBeUndefined();
    expect((await order(NEW_TEXT)).message).toContain("ny tekst hentet");
  });

  it("endrer ingenting når kilden feiler, så kommandoen kan gjentas", async () => {
    const before = await read(`candidates/${ID}.json`);
    const failing = (async () => new Response("", { status: 500 })) as typeof fetch;
    expect((await order(NEW_TEXT, { fetchImpl: failing })).ok).toBe(false);
    expect(await read(`candidates/${ID}.json`)).toBe(before);
  });
});
