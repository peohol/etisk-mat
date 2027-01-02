import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { normalizeSourceUrlKey, SourceRecord } from "@etisk-mat/domain";
import { beforeEach, describe, expect, it } from "vitest";
import { handleAdapt } from "./adaptations";
import {
  createFilePipelineStores,
  listCandidates,
  listImportedRecipes,
  loadCandidate,
  loadSourceExtract,
} from "./fileStores";
import { handleOrderedReruns } from "./orderedRerunsCli";
import { handleStart, handleSubmit } from "./pipelineCli";
import { handleResumeHeldBack } from "./resumeHeldBackCli";
import { unavailableIngredients } from "./steps";

const TS = "2027-01-02T12:00:00.000Z";
const URL = "https://www.example.com/oppskrift/bacon-cheese-omelet/";
const LINES = ["2 slices American cheese", "10 oz cooked bacon", "3 large eggs"];

const SOURCE = SourceRecord.parse({
  id: "src-godkjent-domene",
  title: "Godkjent testdomene",
  sourceType: "manual_entry",
  url: "https://www.example.com/oppskrift",
  license: "Test-lisens (fixture).",
  reliabilityTier: "high",
  approvalStatus: "approved",
  allowedUse: "full",
  allowedForDimensions: ["recipe"],
  retrievalMethodsAllowed: ["manual"],
  createdAt: TS,
  updatedAt: TS,
});
let counter = 0;
const io = {
  now: () => new Date(TS),
  createId: () => `id-${(counter += 1)}`,
  modelName: "claude-code-test",
  sourceRecords: [SOURCE],
  canonicalIngredients: [{ id: "ing-mvt-egg", canonicalName: "Egg" }],
  nutritionEvidence: [],
};

const EXTRACT = {
  title: "Bacon Cheese Omelet",
  language: "en",
  ingredientLines: LINES,
  steps: ["Fry the eggs, and add the bacon and cheese."],
  servings: 2,
  servingsText: "Serves 2",
  sourceUrl: URL,
};

// En vare som ikke finnes, så testen ikke avhenger av ingrediensene vi har.
const ADAPTATION = {
  sourceUrl: URL,
  title: { text: "Osteomelett med prøveost", reason: "Retten har ikke bacon." },
  description: "Enkel omelett med prøveost.",
  changes: [
    {
      sourceLines: [LINES[0]],
      lines: [
        { ingredientId: "ing-proveost", name: "prøveost", quantity: 40, unit: "g", form: "revet" },
      ],
      reason: "Amerikansk smelteost er lite vanlig i Norge.",
    },
    { sourceLines: [LINES[1]], reason: "Dette er en omelett uten kjøtt." },
  ],
  steps: ["Visp eggene.", "Stek eggene, og dryss over osten."],
  newIngredients: [{ id: "ing-proveost", name: "prøveost", category: "meieri" }],
};

/** Slik agenten svarer: den får den tilpassede uthentingen, så baconet er ikke med. */
const STANDARDIZED = {
  id: "recipe-osteomelett-med-proveost",
  title: "Osteomelett med prøveost",
  slug: "osteomelett-med-proveost",
  description: "Enkel omelett med prøveost.",
  servings: 2,
  categories: { meals: ["lunsj"], servingRoles: ["hovedrett"], dishTypes: [] },
  ingredients: [
    {
      ingredientId: "ing-ost",
      sourceLines: ["40 g prøveost, revet"],
      displayQuantity: 40,
      displayUnit: "g",
      canonicalQuantity: 40,
      canonicalUnit: "g",
    },
    {
      ingredientId: "ing-egg",
      sourceLines: [LINES[2]],
      displayQuantity: 3,
      displayUnit: "stk",
    },
  ],
  steps: ["Visp eggene.", "Stek eggene, og dryss over osten."],
  source: {
    id: "src-meta-1",
    sourceType: "manual_entry",
    title: "Godkjent kilde",
    url: URL,
    retrievedAt: TS,
  },
  createdAt: TS,
  updatedAt: TS,
};

let baseDir: string;
const putJson = async (rel: string, value: unknown) => {
  const file = path.join(baseDir, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(value), "utf8");
};
const putAdaptation = (value: unknown = ADAPTATION) => putJson("adaptations/omelett.json", value);
const readText = (rel: string) => readFile(path.join(baseDir, rel), "utf8");
const onlyRecipe = async () => (await listImportedRecipes(baseDir))[0]!;

const start = async (): Promise<string> => {
  await putJson("inbox/omelett.json", {
    sourceRecordId: SOURCE.id,
    sourceUrl: URL,
    rawSourceContent: `<h1>Bacon Cheese Omelet</h1> Serves 2. ${LINES.join("\n")}`,
  });
  const started = await handleStart("omelett.json", baseDir, io);
  expect(started, started.message).toMatchObject({ ok: true });
  return (await listCandidates(baseDir))[0]!.id;
};
const submit = async (id: string, step: string, response?: unknown) => {
  if (response) await putJson(`work/${id}/${step}.response.json`, response);
  const result = await handleSubmit(id, step as Parameters<typeof handleSubmit>[1], baseDir, io);
  expect(result, result.message).toMatchObject({ ok: true });
};
const importOmelette = async (extract: object = EXTRACT): Promise<string> => {
  await handleAdapt(baseDir, { now: io.now });
  const id = await start();
  await submit(id, "extract", extract);
  await submit(id, "standardize", STANDARDIZED);
  await submit(id, "dedup", { decision: "unique", reasoning: "Ingen like.", confidence: 0.9 });
  await submit(id, "canonicalize", {
    decisions: [
      // Modellen tar feil, men varen i tilpasningen er avgjort.
      {
        recipeIngredientId: "ing-proveost",
        decision: "needs_review",
        mergeConfidence: 0.4,
        mergeReason: "Usikker på osten.",
      },
      {
        recipeIngredientId: "ing-egg",
        decision: "match_existing",
        canonicalIngredientId: "ing-mvt-egg",
        mergeConfidence: 0.95,
        mergeReason: "Samme råvare.",
      },
    ],
  });
  return id;
};
/** Ferdig behandlet, så den kan bestilles på nytt. */
const finish = async (id: string) =>
  putJson(`candidates/${id}.json`, {
    ...(await loadCandidate(baseDir, id)),
    status: "needs_review",
  });
const rerun = (id: string) =>
  handleOrderedReruns(baseDir, {
    now: () => new Date("2027-01-02T14:00:00.000Z"),
    orders: {
      listSince: () =>
        Promise.resolve([{ candidateId: id, requestedAt: "2027-01-02T13:00:00.000Z" }]),
    },
  });

beforeEach(async () => {
  // Registeret over tilgjengelighet ligger ved siden av mappen til pipelinen.
  baseDir = path.join(await mkdtemp(path.join(tmpdir(), "adaptations-")), "pipeline");
  await putAdaptation();
});

describe("tilpasninger til norske varer", () => {
  it("gjør den tilpassede retten til oppskriften når en ny side leses inn", async () => {
    const id = await importOmelette();
    const { recipe, sourceIngredientLines } = await onlyRecipe();
    expect(recipe.ingredients.map(({ ingredientId }) => ingredientId)).toEqual([
      "ing-proveost",
      "ing-mvt-egg",
    ]);
    expect(recipe).toMatchObject({
      title: "Osteomelett med prøveost",
      steps: ADAPTATION.steps,
      adaptation: { sourceTitle: "Bacon Cheese Omelet" },
    });
    expect(sourceIngredientLines).toEqual(["40 g prøveost, revet", LINES[2]]);
    expect(JSON.parse(await readText("ingredients/ing-proveost.json"))).toMatchObject({
      canonicalName: "Prøveost",
      category: "meieri",
      status: "draft",
    });
    // Agenten får den tilpassede retten, og kildens ord er tatt vare på.
    expect(await readText(`work/${id}/standardize.prompt.md`)).toContain("40 g prøveost, revet");
    expect((await loadSourceExtract(baseDir, id))?.ingredientLines).toEqual(LINES);
  });

  it("legger en endret tilpasning inn i en ferdig oppskrift når den kjøres på nytt", async () => {
    const id = await importOmelette();
    await finish(id);
    const [cheese, bacon] = ADAPTATION.changes;
    const more = { ...cheese, lines: [{ ...cheese!.lines![0], quantity: 50 }] };
    await putAdaptation({ ...ADAPTATION, changes: [more, bacon] });

    expect((await handleAdapt(baseDir, { dryRun: true })).message).toContain("klar til kjøring");
    const result = await rerun(id);
    expect(result.message).toContain("tilpasset norske varer");
    const { recipe, sourceIngredientLines } = await onlyRecipe();
    expect(recipe.ingredients[0]).toMatchObject({ displayQuantity: 50, canonicalQuantity: 50 });
    expect(sourceIngredientLines[0]).toBe("50 g prøveost, revet");
    expect((await loadCandidate(baseDir, id)).status).toBe("evidence_gathered");
    // Utstyrssteget bruker teksten ordrett.
    expect(JSON.parse(await readText(`work/${id}/step-draft.json`))).toMatchObject({
      steps: ADAPTATION.steps,
    });
    expect((await handleAdapt(baseDir, { dryRun: true })).message).toContain("lagt inn");
  });

  it("lar oppskriften stå urørt når tilpasningen ikke passer", async () => {
    const id = await importOmelette();
    await finish(id);
    const before = await onlyRecipe();
    await putAdaptation({
      ...ADAPTATION,
      changes: [
        ...ADAPTATION.changes,
        { sourceLines: ["1 cup milk"], reason: "Melk trengs ikke." },
      ],
    });
    expect((await rerun(id)).message).toContain("Tilpasningen må rettes først: 1");
    expect((await onlyRecipe()).recipe).toEqual(before.recipe);
    expect((await loadCandidate(baseDir, id)).status).toBe("needs_review");
  });

  it("sier fra om feil i fila før noe er kjørt", async () => {
    const check = async (fields: object) => {
      await putAdaptation({ ...ADAPTATION, ...fields });
      return handleAdapt(baseDir, { dryRun: true });
    };
    expect(await check({})).toMatchObject({ ok: true });
    expect((await check({ newIngredients: [] })).message).toContain("ing-proveost finnes ikke");
    expect((await check({ steps: undefined })).message).toContain("må ha steps");
    expect((await check({ changes: "feil" })).message).toContain("omelett.json: changes");
  });

  it("stopper uthentingen når kilden har fått andre linjer enn tilpasningen bygger på", async () => {
    await handleAdapt(baseDir, { now: io.now });
    const id = await start();
    await putJson(`work/${id}/extract.response.json`, {
      ...EXTRACT,
      ingredientLines: LINES.slice(1),
    });
    const result = await handleSubmit(id, "extract", baseDir, io);
    expect(result).toMatchObject({ ok: false });
    expect(result.message).toContain("Tilpasningen passer ikke med kilden");
  });

  it("viser vekten på de nye linjene, og stopper når kokt eller tørr ikke er avgjort", async () => {
    await importOmelette();
    const change = (line: object) => ({
      ...ADAPTATION,
      changes: [
        ...ADAPTATION.changes,
        {
          sourceLines: [LINES[2]],
          lines: [{ name: "ris", quantity: 240, unit: "ml", condition: "kokt", ...line }],
          reason: "Ris i stedet for egg.",
        },
      ],
    });
    const rice = { ingredientId: "ing-kokt-ris" };
    await putJson("ingredients/ing-kokt-ris.json", {
      id: "ing-kokt-ris",
      canonicalName: "Ris",
      slug: "kokt-ris",
      category: "korn",
      cookedForm: { dryFraction: 0.35, densityGramPerMl: 0.68 },
      createdAt: TS,
      updatedAt: TS,
    });
    for (const condition of ["kokt", "ferdigkokt", "dampet", undefined]) {
      await putAdaptation(change({ ...rice, condition }));
      expect(await handleAdapt(baseDir, { dryRun: true })).toMatchObject({
        ok: false,
        message: expect.stringContaining("skriv measuredAs"),
      });
    }
    // 240 ml · 0,68 g/ml · 0,35 = 57 g tørr ris.
    await putAdaptation(change({ ...rice, measuredAs: "cooked" }));
    const { message } = await handleAdapt(baseDir, { dryRun: true });
    expect(message).toContain("Regnes som: 240 ml ris, kokt = 57 g");
  });

  it("stopper en endring som bygger på en kilde som ikke er godkjent", async () => {
    await putAdaptation({
      ...ADAPTATION,
      changes: [{ ...ADAPTATION.changes[0], sourceUrl: "https://blogg.example.org/ost" }],
    });
    expect(await handleAdapt(baseDir, { dryRun: true })).toMatchObject({
      ok: false,
      message: expect.stringContaining("ikke en godkjent kilde"),
    });
  });

  it("lar stegene skrives som vanlig når filen bare sier hva den nye erstatter", async () => {
    await putJson("recipes/recipe-gammel.json", {
      candidateId: "gammel",
      provenance: {},
      sourceIngredientLines: [],
      importedAt: TS,
      recipe: { ...STANDARDIZED, id: "recipe-gammel", slug: "gammel", title: "Gammel omelett" },
    });
    await putAdaptation({ sourceUrl: URL, replaces: "recipe-gammel" });
    expect(await handleAdapt(baseDir, { dryRun: true })).toMatchObject({ ok: true });
    const id = await start();
    await submit(id, "extract", EXTRACT);
    await submit(id, "standardize", {
      ...STANDARDIZED,
      ingredients: LINES.map((line, index) => ({
        ingredientId: ["ing-ost", "ing-bacon", "ing-egg"][index],
        sourceLines: [line],
        displayQuantity: [2, 280, 3][index],
        displayUnit: index === 1 ? "g" : "stk",
        ...(index === 1 ? { canonicalQuantity: 280, canonicalUnit: "g" } : {}),
      })),
      steps: ["Stek eggene, og ha i bacon og ost."],
    });
    expect(existsSync(path.join(baseDir, `work/${id}/step-draft.json`))).toBe(false);
  });

  it("lar en ny rett erstatte én bestemt oppskrift, og bare den", async () => {
    const id = await importOmelette();
    const original = (await onlyRecipe()).recipe;
    const entry = { provenance: {}, sourceIngredientLines: [], importedAt: TS };
    for (const name of ["gammel", "annen"])
      await putJson(`recipes/recipe-${name}.json`, {
        ...entry,
        candidateId: name,
        recipe: { ...original, id: `recipe-${name}`, slug: name },
      });
    const compared = async () =>
      (
        await createFilePipelineStores(baseDir, {
          excludeCandidateId: id,
        }).corpus.findComparableRecipes("omelett", [])
      ).map(({ recipeId }) => recipeId);
    expect((await compared()).sort()).toEqual(["recipe-annen", "recipe-gammel"]);

    await putAdaptation({ ...ADAPTATION, replaces: "recipe-gammel" });
    expect(await handleAdapt(baseDir, { dryRun: true })).toMatchObject({ ok: true });
    expect(await compared()).toEqual(["recipe-annen"]);

    const otherUrl = `${URL}gammel/`;
    await putJson("candidates/gammel.json", {
      ...(await loadCandidate(baseDir, id)),
      id: "gammel",
      sourceUrl: otherUrl,
      fingerprint: normalizeSourceUrlKey(otherUrl),
    });
    const back = { sourceUrl: otherUrl, replaces: original.id };
    await putJson("adaptations/gammel.json", back);
    expect((await handleAdapt(baseDir, { dryRun: true })).message).toContain(
      "ingen av dem ville blitt vist",
    );
    await rm(path.join(baseDir, "adaptations/gammel.json"));

    // Steg som står i tilpasningen, er ferdig skrevet.
    expect(existsSync(path.join(baseDir, `work/${id}/step-draft.json`))).toBe(true);
    for (const replaces of ["recipe-finnes-ikke", original.id]) {
      await putAdaptation({ ...ADAPTATION, replaces });
      expect((await handleAdapt(baseDir, { dryRun: true })).message).toContain(
        "kan ikke erstattes",
      );
    }
  });
});

describe("tilgjengelighet i norske butikker (ADR 20270102-vftf)", () => {
  const shops = (...chains: string[]) =>
    chains.map((chain) => ({ chain, lastSeen: TS, product: "Varen 400 g" }));
  const entry = (ingredientId: string, fields: object = {}) => ({
    ingredientId,
    class: "common",
    basis: { checkedAt: TS, chains: shops("BUNNPRIS", "MENY_NO") },
    confidence: 0.8,
    ...fields,
  });
  const putRegister = (...entries: object[]) =>
    putJson("../availability/ingredients.json", { entries });
  const product = (line: string, name: string, role = "essential") => ({
    line,
    name,
    nameNb: name,
    role,
  });
  const extractWith = async (id: string, products?: object[]) => {
    await putJson(`work/${id}/extract.response.json`, { ...EXTRACT, products });
    return handleSubmit(id, "extract", baseDir, io);
  };

  it("stopper rett etter uthentingen når en nødvendig vare ikke er vurdert eller ikke er å få", async () => {
    await putAdaptation({ ...ADAPTATION, changes: [ADAPTATION.changes[1]] });
    const id = await start();
    const cheese = product(LINES[0]!, "American cheese");
    await putRegister(entry("ing-mvt-egg"));
    expect((await extractWith(id)).message).toContain('mangler "products"');
    expect((await extractWith(id, [product("1 cup milk", "milk")])).message).toContain(
      "ikke er en av linjene",
    );
    expect((await extractWith(id, [cheese])).message).toContain(
      "Tilgjengelighet: «American cheese» er ikke vurdert",
    );
    expect((await loadCandidate(baseDir, id)).status).toBe("prefiltered");

    const rare = entry("ing-ost", {
      variant: { name: "amerikansk ost", terms: ["american cheese"] },
      class: "hard_to_find",
      basis: {
        checkedAt: TS,
        searchTerms: ["american cheese", "amerikansk ost"],
        controlSearch: "cheddar",
        note: "Ingen treff, og varen importeres ikke til norske dagligvarebutikker.",
      },
    });
    await putRegister(rare);
    expect((await extractWith(id, [cheese])).message).toContain("må tilpasses eller forkastes");
    // Et eksempel i kilden stopper ingenting. Da brukes den vanlige varen.
    const example = product(LINES[0]!, "American cheese", "example");
    expect(await extractWith(id, [example])).toMatchObject({ ok: true });
  });

  it("slipper gjennom en vare tilpasningen har byttet, og stopper før det hentes data når resten ikke er vurdert", async () => {
    await putRegister(entry("ing-proveost"));
    const id = await importOmelette({
      ...EXTRACT,
      products: [product(LINES[0]!, "American cheese")],
    });
    await submit(id, "evidence");
    expect(await loadCandidate(baseDir, id)).toMatchObject({
      status: "blocked_on_ingredients",
      lastError: expect.stringContaining("Tilgjengelighet: «Egg» er ikke vurdert"),
    });
    const resume = () =>
      handleResumeHeldBack(baseDir, {
        decisions: { list: async () => [], deleteByIngredient: async () => false },
      });
    expect((await resume()).message).toContain("«Egg» er ikke vurdert");

    await putRegister(entry("ing-mvt-egg"), entry("ing-proveost"));
    expect((await resume()).message).not.toContain("Tilgjengelighet:");
  });

  it("krever at varen en tilpasning bytter til, selv er lett å få", async () => {
    await putRegister(entry("ing-mvt-egg"));
    expect((await handleAdapt(baseDir, { dryRun: true })).message).toContain(
      "«prøveost» er ikke vurdert",
    );
    await putRegister(entry("ing-proveost"));
    expect(await handleAdapt(baseDir, { dryRun: true })).toMatchObject({ ok: true });

    // Samme regel når en ferdig oppskrift får en endret tilpasning.
    const id = await importOmelette({ ...EXTRACT, products: [] });
    await finish(id);
    const [cheese, bacon] = ADAPTATION.changes;
    const more = { ...cheese, lines: [{ ...cheese!.lines![0], quantity: 50 }] };
    await putAdaptation({ ...ADAPTATION, changes: [more, bacon] });
    await putRegister(entry("ing-mvt-egg"));
    expect((await rerun(id)).message).toContain("«prøveost» er ikke vurdert");
    expect((await loadCandidate(baseDir, id)).status).toBe("needs_review");
  });

  it("stopper ikke en ferdig oppskrift som regnes ut på nytt", async () => {
    const id = await importOmelette();
    await putRegister(entry("ing-mvt-egg"));
    const candidate = await loadCandidate(baseDir, id);
    const { recipe } = await onlyRecipe();
    const stores = createFilePipelineStores(baseDir);
    expect(await unavailableIngredients(candidate, recipe, stores)).toHaveLength(1);
    expect(
      await unavailableIngredients({ ...candidate, reworkStartedAt: TS }, recipe, stores),
    ).toEqual([]);
    // Er kilden hentet på nytt, kan varene være andre. En senere utregning stopper likevel ikke.
    const reread = { ...candidate, sourceRefetchedAt: TS, reworkStartedAt: TS };
    expect(await unavailableIngredients(reread, recipe, stores)).toHaveLength(1);
    const later = { ...reread, reworkStartedAt: "2027-01-03T12:00:00.000Z" };
    expect(await unavailableIngredients(later, recipe, stores)).toEqual([]);
  });
});
