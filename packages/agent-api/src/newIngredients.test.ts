import { describe, expect, it } from "vitest";
import type {
  Ingredient,
  IngredientReviewDecision,
  Recipe,
  RecipeOverride,
} from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { dispatch } from "./dispatch";
import {
  buildIngredientIndex,
  checkChoice,
  dedupKey,
  nameSimilarity,
  nearMatches,
  sameName,
} from "./ingredientDedup";
import type { NewIngredientPort } from "./newIngredients";
import { fakePorts, KEY_FOR, memoryQueue } from "./testPorts";

const TOKEN = "5d2f0c1a-7b3e-4f6a-9c8d-1e2f3a4b5c6d";
const mapId = createFixtureIdToUuidMapper();
const RATIONALE = "Samme råvare, bare et annet navn i oppskriften.";

function ingredient(fixtureId: string, name: string, status: string, slug?: string): Ingredient {
  return {
    id: mapId(fixtureId),
    slug: slug ?? fixtureId.replace(/^ing-(mvt-)?/, ""),
    canonicalName: name,
    category: "annet",
    status,
    evidenceIds: [],
    isExampleData: false,
  } as unknown as Ingredient;
}

const INGREDIENTS = [
  ingredient("ing-mvt-rapsolje", "Rapsolje", "needs_review"),
  ingredient("ing-mvt-lok", "Løk", "needs_review"),
  ingredient("ing-mvt-tofu", "Tofu", "needs_review"),
  ingredient("ing-yoghurt", "Yoghurt naturell", "draft", "yoghurt-naturell"),
  ingredient("ing-kylling", "Kylling", "draft"),
  ingredient("ing-matolje", "Nøytral matolje", "draft"),
  ingredient("ing-rodlok", "Rødløk", "draft"),
  ingredient("ing-tofu-2", "tofu", "draft"),
  ingredient("ing-kylling-2", "Kylling", "draft"),
];
const id = (fixtureId: string) => mapId(fixtureId);

function decision(
  ingredientId: string,
  type: IngredientReviewDecision["decision"],
): IngredientReviewDecision {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    ingredientId,
    decision: type,
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-01T00:00:00.000Z",
  };
}

/** En redaktørendring der ingrediensen står med id-en fra filene, slik admin lagrer den. */
const editedWith = (ingredientId: string) =>
  ({ recipeId: "oppskrift", ingredients: [{ ingredientId }] }) as unknown as RecipeOverride;

describe("deterministisk dedup", () => {
  it("normaliserer store bokstaver, æøå, aksenter, tegnsetting og ordrekkefølge", () => {
    expect(dedupKey("Rødløk")).toBe("rodlok");
    expect(dedupKey("Løk, rød")).toBe(dedupKey("rød løk"));
    expect(dedupKey("Jalapeño")).toBe("jalapeno");
    expect(nameSimilarity("Pak choi", "pakchoi")?.score).toBe(1);
    expect(sameName("rød løk", "Rødløk")).toBe(true);
    expect(nameSimilarity("Kyling", "Kylling")?.why).toBe("nesten lik stavemåte");
    expect(nameSimilarity("Rapsolje", "Gulrot")).toBeNull();
  });

  const index = buildIngredientIndex({
    ingredients: INGREDIENTS,
    aliases: [{ ingredientId: id("ing-mvt-lok"), alias: "Kepaløk" }],
    decisions: [decision("ing-kylling", "approved_new")],
    corpusIds: ["ing-mvt-rapsolje", "ing-mvt-lok", "ing-mvt-tofu", "ing-yoghurt"],
    mapId,
  });
  const entry = (fixtureId: string) => index.byLookup.get(fixtureId)!;

  it("gir hver rad rolle og fil-id, også når slug og fil-id avviker", () => {
    expect(entry("ing-yoghurt")).toMatchObject({ role: "corpus", slug: "yoghurt-naturell" });
    expect(entry("ing-kylling")).toMatchObject({ role: "approved_draft", id: id("ing-kylling") });
    expect(entry("ing-matolje").role).toBe("pending_draft");
    expect(index.byLookup.get(id("ing-rodlok"))?.fixtureId).toBe("ing-rodlok");
  });

  it("create_new er ulovlig når navnet finnes (navn, slug eller alias)", () => {
    const tofu = checkChoice(index, entry("ing-tofu-2"), { choice: "create_new" }, []);
    expect(tofu).toMatchObject({ ok: false, code: "duplicate_exists" });
    const kylling = checkChoice(index, entry("ing-kylling-2"), { choice: "create_new" }, []);
    expect(kylling).toMatchObject({ ok: false, code: "duplicate_exists" });
    expect(checkChoice(index, entry("ing-rodlok"), { choice: "create_new" }, [])).toMatchObject({
      ok: true,
      decision: "approved_new",
    });
  });

  it("create_new stopper når en annen agent har samme navn til kontroll", () => {
    const pending = [
      {
        taskId: "t",
        createdAt: "2026-12-09T13:00:00.000Z",
        ingredientId: "x",
        choice: "create_new" as const,
        name: "rød løk",
        alias: null,
      },
    ];
    expect(
      checkChoice(index, entry("ing-rodlok"), { choice: "create_new" }, pending),
    ).toMatchObject({ ok: false, code: "duplicate_pending" });
  });

  it("merge og alias krever et godkjent mål, og alias kan ikke være kjent fra før", () => {
    const draft = entry("ing-matolje");
    expect(checkChoice(index, draft, { choice: "merge" }, [])).toMatchObject({
      code: "target_required",
    });
    expect(checkChoice(index, draft, { choice: "merge", target: "rodlok" }, [])).toMatchObject({
      code: "invalid_target",
    });
    expect(checkChoice(index, draft, { choice: "merge", target: "rapsolje" }, [])).toMatchObject({
      ok: true,
      decision: "matched_existing",
    });
    expect(
      checkChoice(index, draft, { choice: "alias", target: "ing-mvt-rapsolje" }, []),
    ).toMatchObject({ ok: true, alias: "Nøytral matolje" });
    expect(
      checkChoice(index, draft, { choice: "alias", target: "lok", alias: "kepaløk" }, []),
    ).toMatchObject({ code: "alias_known" });
    expect(
      checkChoice(index, draft, { choice: "alias", target: "rapsolje", alias: "Løk" }, []),
    ).toMatchObject({ code: "alias_taken" });
    // Et utkast godkjent som nytt er et gyldig mål.
    expect(
      checkChoice(index, entry("ing-kylling-2"), { choice: "merge", target: "kylling" }, []),
    ).toMatchObject({ ok: true });
  });

  it("nære treff rangeres og tar med alias", () => {
    const near = nearMatches(index, "Rødløk");
    expect(near[0]).toMatchObject({ slug: "lok", canBeTarget: true });
  });
});

describe("nære slektninger (#684)", () => {
  const names = (list: Array<{ name: string }>) => list.map((match) => match.name);
  const corpus = [
    ingredient("ing-mvt-chilipulver", "Chilipulver", "needs_review"),
    ingredient("ing-mvt-lasagneplater", "Lasagneplater", "needs_review"),
    ingredient("ing-mvt-squash", "Squash", "needs_review"),
    ingredient("ing-mvt-hvitlok", "Hvitløk", "needs_review"),
    ingredient("ing-mvt-balsamicoeddik", "Balsamicoeddik", "needs_review"),
    ingredient("ing-mvt-gulrot", "Gulrot", "needs_review"),
    ingredient("ing-pasta", "Pasta", "draft"),
  ];
  const index = buildIngredientIndex({
    ingredients: corpus,
    aliases: [],
    decisions: [],
    corpusIds: corpus.map((row) => `ing-mvt-${row.slug}`).filter((id) => id !== "ing-mvt-pasta"),
    mapId,
    // Navnene er lest fra Matvaretabellen (05.016, 06.085 og 06.036).
    sourceNames: [
      { ingredientId: "ing-mvt-lasagneplater", name: "Pasta, naturell, tørr" },
      { ingredientId: "ing-mvt-squash", name: "Squash, zucchini, rå" },
      { ingredientId: "ing-mvt-gulrot", name: "Gulrot, norsk, rå" },
    ],
  });

  it("finner slektninger med samme orddel, og siste ledd går foran første", () => {
    expect(nearMatches(index, "Chiliflak")).toMatchObject([
      { name: "Chilipulver", why: "har orddelen «chili» felles", canBeTarget: true },
    ]);
    expect(names(nearMatches(index, "Hvitvinseddik"))).toEqual(["Balsamicoeddik", "Hvitløk"]);
  });

  it("finner ingrediensen som bruker matvaren i næringskilden, uten å sperre for en ny", () => {
    const [pasta] = nearMatches(index, "Pasta", { excludeId: id("ing-pasta") });
    expect(pasta).toMatchObject({ name: "Lasagneplater", matchedName: "Pasta, naturell, tørr" });
    expect(pasta!.score).toBeLessThan(1);
    expect(
      checkChoice(index, index.byLookup.get("ing-pasta")!, { choice: "create_new" }, []),
    ).toMatchObject({ ok: true });
    expect(names(nearMatches(index, "Zucchini"))).toEqual(["Squash"]);
  });

  it("beskrivelser i matvarenavnet gir ikke treff", () => {
    expect(nearMatches(index, "Norsk ost")).toEqual([]);
  });

  it("samme kategori går foran ved lik score", () => {
    const two = buildIngredientIndex({
      ingredients: [
        { ...ingredient("ing-mvt-chilisaus", "Chilisaus", "needs_review") },
        {
          ...ingredient("ing-mvt-chilipulver", "Chilitopp", "needs_review"),
          category: "krydder_urter",
        },
      ],
      aliases: [],
      decisions: [],
      corpusIds: ["ing-mvt-chilisaus", "ing-mvt-chilipulver"],
      mapId,
    });
    expect(names(nearMatches(two, "Chiliflak", { category: "krydder_urter" }))).toEqual([
      "Chilitopp",
      "Chilisaus",
    ]);
  });

  it("new_ingredient_candidates bruker matvarenavnene fra korpuset i repoet", async () => {
    const { ports } = fakePorts();
    const result = await dispatch(
      {
        ...ports,
        content: { ...ports.content, listIngredients: async () => corpus },
        newIngredients: {
          listDecisions: async () => [],
          recordDecision: async () => ({ ok: true }),
          addAlias: async () => ({ ok: true, created: true }),
          setCategory: async () => ({ stored: true }),
        },
        queue: { ...ports.queue, list: async () => [] },
      },
      KEY_FOR.kontroll,
      { action: "new_ingredient_candidates", input: { ingredient: "pasta" } },
    );
    expect(result).toMatchObject({
      ok: true,
      data: { nearMatches: [{ name: "Lasagneplater" }], createNewAllowed: true },
    });
  });
});

/** Køen og beslutningene i minnet, så hele flyten kan kjøres gjennom dispatch. */
function setup(decisions: IngredientReviewDecision[] = []) {
  const base = fakePorts();
  const stored = [...decisions];
  const aliases: Array<{ ingredientId: string; alias: string }> = [];
  const categories = new Map<string, string>();
  const port: NewIngredientPort = {
    listDecisions: async () => stored,
    recordDecision: async (input) => {
      const existing = stored.find((d) => d.ingredientId === input.ingredientId);
      if (existing) return { ok: false, code: "already_decided", existing };
      stored.push({
        ...decision(input.ingredientId, input.decision),
        ...(input.matchedIngredientId ? { matchedIngredientId: input.matchedIngredientId } : {}),
        reviewedBy: input.reviewedBy,
      });
      return { ok: true };
    },
    addAlias: async (input) => {
      if (aliases.some((a) => a.alias === input.alias && a.ingredientId === input.ingredientId)) {
        return { ok: true, created: false };
      }
      aliases.push(input);
      return { ok: true, created: true };
    },
    setCategory: async ({ ingredientId, category }) => {
      if (categories.has(ingredientId)) return { stored: false };
      categories.set(ingredientId, category);
      return { stored: true };
    },
  };
  const { queue, tasks, claim, find } = memoryQueue(base.ports.queue);
  const ports = {
    ...base.ports,
    newIngredients: port,
    content: {
      ...base.ports.content,
      listIngredients: async () => INGREDIENTS,
      listAliases: async () => aliases,
    },
    queue,
  };
  return { ports, tasks, stored, aliases, categories, claim, find };
}

describe("nye ingredienser gjennom agentkøen", () => {
  it("koordinatoren legger bare utkast uten beslutning i køen, idempotent", async () => {
    const { ports } = setup([decision("ing-kylling", "approved_new")]);
    expect(
      await dispatch(ports, KEY_FOR.kunnskap, { action: "enqueue_new_ingredient_tasks" }),
    ).toMatchObject({ code: "forbidden" });
    const first = await dispatch(ports, KEY_FOR.koordinator, {
      action: "enqueue_new_ingredient_tasks",
    });
    // Matolje, rødløk, tofu (2) og kylling (2): kylling (1) er godkjent, yoghurt er i korpuset.
    expect(first).toMatchObject({ ok: true, data: { created: 4 } });
    const again = await dispatch(ports, KEY_FOR.koordinator, {
      action: "enqueue_new_ingredient_tasks",
    });
    expect(again).toMatchObject({ ok: true, data: { created: 0, alreadyQueued: 4 } });
  });

  it("tar med utkast fra siste kjøring: de overføres til databasen før køen leses", async () => {
    const { ports } = setup();
    // Databasen mangler utkastet til overføringen har kjørt (slik det var i pilot B, #607).
    const inDatabase: Ingredient[] = [];
    const result = await dispatch(
      {
        ...ports,
        content: { ...ports.content, listIngredients: async () => inDatabase },
        newIngredients: {
          ...ports.newIngredients,
          syncFromPipeline: async () => {
            inDatabase.push(ingredient("ing-lonnesirup", "Lønnesirup", "draft"));
            return {
              ok: true,
              added: ["Lønnesirup"],
              conflicts: [],
              remaining: 0,
              unusedDraftIds: [],
            };
          },
        },
      },
      KEY_FOR.koordinator,
      { action: "enqueue_new_ingredient_tasks" },
    );
    expect(result).toMatchObject({
      ok: true,
      data: { created: 1, fromPipeline: { added: ["Lønnesirup"], remaining: 0 } },
    });
  });

  it("avbryter oppgaver om utkast ingen oppskrift bruker lenger, også blokkerte, og lager dem ikke igjen", async () => {
    const { ports, find } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_new_ingredient_tasks" });
    const statusOf = (fixtureId: string) =>
      find("review_ingredient", id(fixtureId)).map((task) => task.status);
    find("review_ingredient", id("ing-matolje"))[0]!.status = "blocked";
    find("review_ingredient", id("ing-tofu-2"))[0]!.status = "claimed";
    // Fil-køen bruker ingen av de fire, men en oppskrift i databasen bruker rødløken.
    const unusedDraftIds = ["ing-matolje", "ing-kylling-2", "ing-tofu-2", "ing-rodlok"].map(id);
    const withUnused = {
      ...ports,
      content: {
        ...ports.content,
        listRecipes: async () =>
          [{ ingredients: [{ ingredientId: id("ing-rodlok") }] }] as unknown as Recipe[],
      },
      newIngredients: {
        ...ports.newIngredients,
        syncFromPipeline: async () => ({
          ok: true as const,
          added: [],
          conflicts: [],
          remaining: 0,
          unusedDraftIds,
        }),
      },
    };
    const enqueue = () =>
      dispatch(withUnused, KEY_FOR.koordinator, { action: "enqueue_new_ingredient_tasks" });
    expect(await enqueue()).toMatchObject({ ok: true, data: { cancelled: 2, created: 0 } });
    expect(statusOf("ing-matolje")).toEqual(["cancelled"]);
    expect(statusOf("ing-kylling-2")).toEqual(["cancelled"]);
    expect(statusOf("ing-tofu-2")).toEqual(["claimed"]);
    expect(statusOf("ing-rodlok")).toEqual(["pending"]);
    expect(await enqueue()).toMatchObject({ ok: true, data: { cancelled: 0, created: 0 } });

    // Tas utkastet i bruk igjen, får det en ny oppgave.
    unusedDraftIds.length = 0;
    expect(await enqueue()).toMatchObject({ ok: true, data: { created: 2 } });
  });

  it.each([
    ["bare brukes i en redaktørendring", async () => [editedWith("ing-matolje")], 1],
    [
      "kanskje brukes i en redaktørendring som ikke kan leses",
      () => Promise.reject(new Error("nede")),
      0,
    ],
  ])(
    "avbryter ikke oppgaven om et utkast som %s",
    async (_name, listRecipeOverrides, cancelled) => {
      const { ports, find } = setup();
      await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_new_ingredient_tasks" });
      const result = await dispatch(
        {
          ...ports,
          content: { ...ports.content, listRecipes: async () => [], listRecipeOverrides },
          newIngredients: {
            ...ports.newIngredients,
            syncFromPipeline: async () => ({
              ok: true as const,
              added: [],
              conflicts: [],
              remaining: 0,
              unusedDraftIds: ["ing-matolje", "ing-kylling-2"].map(id),
            }),
          },
        },
        KEY_FOR.koordinator,
        { action: "enqueue_new_ingredient_tasks" },
      );
      expect(result).toMatchObject({ ok: true, data: { cancelled, created: 0 } });
      expect(find("review_ingredient", id("ing-matolje"))[0]!.status).toBe("pending");
    },
  );

  it("sier fra når overføringen ikke er mulig, i stedet for å melde tom kø", async () => {
    const { ports } = setup();
    const result = await dispatch(
      {
        ...ports,
        newIngredients: {
          ...ports.newIngredients,
          syncFromPipeline: async () => ({ ok: false, message: "Slått av her." }),
        },
      },
      KEY_FOR.koordinator,
      { action: "enqueue_new_ingredient_tasks" },
    );
    expect(result).toMatchObject({ ok: false, code: "unavailable", message: "Slått av her." });
  });

  it("alias: agent foreslår, ingenting lagres før kontrollen godkjenner", async () => {
    const { ports, find, claim, stored, aliases, tasks } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_new_ingredient_tasks" });
    const [task] = find("review_ingredient", id("ing-matolje"));
    claim(task!.id);

    const candidates = await dispatch(ports, KEY_FOR.kunnskap, {
      action: "new_ingredient_candidates",
      input: { ingredient: "matolje" },
    });
    expect(candidates).toMatchObject({ ok: true, data: { createNewAllowed: true } });

    const decided = await dispatch(ports, KEY_FOR.kunnskap, {
      action: "decide_new_ingredient",
      input: {
        taskId: task!.id,
        claimToken: TOKEN,
        choice: "alias",
        target: "rapsolje",
        rationale: RATIONALE,
      },
    });
    expect(decided).toMatchObject({ ok: true, data: { alias: "Nøytral matolje" } });
    expect(stored).toHaveLength(0);
    expect(aliases).toHaveLength(0);
    expect(tasks.get(task!.id)?.status).toBe("done");

    const [check] = find("quality_check", id("ing-matolje"));
    expect(check?.payload).toMatchObject({ reviewWith: "review_new_ingredient", choice: "alias" });
    claim(check!.id);
    expect(
      await dispatch(ports, KEY_FOR.kunnskap, {
        action: "review_new_ingredient",
        input: { taskId: check!.id, claimToken: TOKEN, verdict: "approve", reason: RATIONALE },
      }),
    ).toMatchObject({ code: "forbidden" });
    const approved = await dispatch(ports, KEY_FOR.kontroll, {
      action: "review_new_ingredient",
      input: { taskId: check!.id, claimToken: TOKEN, verdict: "approve", reason: RATIONALE },
    });
    expect(approved).toMatchObject({ ok: true, data: { decision: "matched_existing" } });
    expect(stored).toEqual([
      expect.objectContaining({
        ingredientId: "ing-matolje",
        decision: "matched_existing",
        matchedIngredientId: "ing-mvt-rapsolje",
      }),
    ]);
    expect(aliases).toEqual([{ ingredientId: id("ing-mvt-rapsolje"), alias: "Nøytral matolje" }]);
  });

  it("kategorien foreslås med create_new og lagres først når kontrollen godkjenner (#683)", async () => {
    const { ports, find, claim, categories, tasks } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_new_ingredient_tasks" });
    const [task] = find("review_ingredient", id("ing-rodlok"));
    claim(task!.id);
    const decide = (extra: Record<string, unknown>) =>
      dispatch(ports, KEY_FOR.kunnskap, {
        action: "decide_new_ingredient",
        input: { taskId: task!.id, claimToken: TOKEN, rationale: RATIONALE, ...extra },
      });
    // Bare for en ny ingrediens, og bare kjente kategorier.
    expect(await decide({ choice: "merge", target: "lok", category: "grønnsak" })).toMatchObject({
      ok: false,
    });
    expect(await decide({ choice: "create_new", category: "rotfrukt" })).toMatchObject({
      ok: false,
    });
    expect(tasks.get(task!.id)?.status).toBe("claimed");
    expect(await decide({ choice: "create_new", category: "grønnsak" })).toMatchObject({
      ok: true,
      data: { category: "grønnsak" },
    });
    const [check] = find("quality_check", id("ing-rodlok"));
    expect(check?.payload).toMatchObject({ category: "annet", proposedCategory: "grønnsak" });
    expect(categories.size).toBe(0);
    claim(check!.id);
    expect(
      await dispatch(ports, KEY_FOR.kontroll, {
        action: "review_new_ingredient",
        input: { taskId: check!.id, claimToken: TOKEN, verdict: "approve", reason: RATIONALE },
      }),
    ).toMatchObject({ ok: true, data: { category: "grønnsak", categoryStored: true } });
    expect([...categories]).toEqual([["ing-rodlok", "grønnsak"]]);
  });

  it("en animalsk kategori kan ikke rettes bort", async () => {
    const { ports, find, claim } = setup();
    const milk = { ...ingredient("ing-lefse-ost", "Prim", "draft"), category: "meieri" as const };
    const withMilk = {
      ...ports,
      content: { ...ports.content, listIngredients: async () => [...INGREDIENTS, milk] },
    };
    await dispatch(withMilk, KEY_FOR.koordinator, { action: "enqueue_new_ingredient_tasks" });
    const [task] = find("review_ingredient", id("ing-lefse-ost"));
    claim(task!.id);
    expect(
      await dispatch(withMilk, KEY_FOR.kunnskap, {
        action: "decide_new_ingredient",
        input: {
          taskId: task!.id,
          claimToken: TOKEN,
          choice: "create_new",
          category: "annet",
          rationale: RATIONALE,
        },
      }),
    ).toMatchObject({ ok: false, code: "invalid_category" });
  });

  it("create_new av et eksisterende navn avvises, og agenten beholder oppgaven", async () => {
    const { ports, find, claim, tasks } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_new_ingredient_tasks" });
    const [task] = find("review_ingredient", id("ing-tofu-2"));
    claim(task!.id);
    const result = await dispatch(ports, KEY_FOR.kunnskap, {
      action: "decide_new_ingredient",
      input: { taskId: task!.id, claimToken: TOKEN, choice: "create_new", rationale: RATIONALE },
    });
    expect(result).toMatchObject({ ok: false, code: "duplicate_exists" });
    expect(tasks.get(task!.id)?.status).toBe("claimed");
    expect(find("quality_check", id("ing-tofu-2"))).toHaveLength(0);
  });

  it("to like utkast samtidig: bare det første kan opprettes som nytt", async () => {
    const { ports, find, claim } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_new_ingredient_tasks" });
    const [first] = find("review_ingredient", id("ing-kylling"));
    const [second] = find("review_ingredient", id("ing-kylling-2"));
    claim(first!.id);
    claim(second!.id);
    const decide = (taskId: string) =>
      dispatch(ports, KEY_FOR.kunnskap, {
        action: "decide_new_ingredient",
        input: { taskId, claimToken: TOKEN, choice: "create_new", rationale: RATIONALE },
      });
    expect(await decide(first!.id)).toMatchObject({ ok: true });
    expect(await decide(second!.id)).toMatchObject({ ok: false, code: "duplicate_pending" });
  });

  it("samtidige create_new for samme navn: det eldste forslaget vinner ved kontroll", async () => {
    const { ports, find, claim, stored } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_new_ingredient_tasks" });
    const [first] = find("review_ingredient", id("ing-kylling"));
    const [second] = find("review_ingredient", id("ing-kylling-2"));
    claim(first!.id);
    claim(second!.id);
    const decide = (taskId: string) =>
      dispatch(ports, KEY_FOR.kunnskap, {
        action: "decide_new_ingredient",
        input: { taskId, claimToken: TOKEN, choice: "create_new", rationale: RATIONALE },
      });
    // Begge kallene startes før noen av dem er ferdige, så begge passerer dedup.
    const results = await Promise.all([decide(first!.id), decide(second!.id)]);
    expect(results.map((r) => r.ok)).toEqual([true, true]);
    const [checkFirst] = find("quality_check", id("ing-kylling"));
    const [checkSecond] = find("quality_check", id("ing-kylling-2"));
    const approve = (taskId: string) => {
      claim(taskId);
      return dispatch(ports, KEY_FOR.kontroll, {
        action: "review_new_ingredient",
        input: { taskId, claimToken: TOKEN, verdict: "approve", reason: RATIONALE },
      });
    };
    // Det senere forslaget kan ikke godkjennes mens det eldre venter …
    expect(await approve(checkSecond!.id)).toMatchObject({ code: "duplicate_pending" });
    // … det eldre kan, uavhengig av rekkefølgen kontrolløren tar dem i …
    expect(await approve(checkFirst!.id)).toMatchObject({ ok: true });
    // … og deretter stoppes det senere av at navnet finnes.
    expect(await approve(checkSecond!.id)).toMatchObject({ code: "duplicate_exists" });
    expect(stored.map((d) => d.ingredientId)).toEqual(["ing-kylling"]);
  });

  it("underkjent valg legges tilbake i køen, eller i avklaringskøen med block", async () => {
    const { ports, find, claim, stored } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_new_ingredient_tasks" });
    const [task] = find("review_ingredient", id("ing-rodlok"));
    claim(task!.id);
    await dispatch(ports, KEY_FOR.kunnskap, {
      action: "decide_new_ingredient",
      input: { taskId: task!.id, claimToken: TOKEN, choice: "create_new", rationale: RATIONALE },
    });
    const [check] = find("quality_check", id("ing-rodlok"));
    claim(check!.id);
    const rejected = await dispatch(ports, KEY_FOR.kontroll, {
      action: "review_new_ingredient",
      input: {
        taskId: check!.id,
        claimToken: TOKEN,
        verdict: "reject",
        reason: "Rødløk er en variant av løk; avklar om den skal være egen.",
        block: true,
      },
    });
    expect(rejected).toMatchObject({ ok: true, data: { blocked: true } });
    expect(stored).toHaveLength(0);
    const again = find("review_ingredient", id("ing-rodlok")).find((t) => t.status === "blocked");
    expect(again?.payload).toMatchObject({
      name: "Rødløk",
      rejected: { choice: "create_new" },
    });
    // Blokkert utkast legges ikke inn på nytt.
    const enqueue = await dispatch(ports, KEY_FOR.koordinator, {
      action: "enqueue_new_ingredient_tasks",
    });
    expect(enqueue).toMatchObject({ ok: true, data: { created: 0 } });
  });

  it("godkjenning kjører dedup på nytt og stopper hvis en redaktør har vurdert imens", async () => {
    const { ports, find, claim, stored } = setup();
    await dispatch(ports, KEY_FOR.koordinator, { action: "enqueue_new_ingredient_tasks" });
    const [task] = find("review_ingredient", id("ing-rodlok"));
    claim(task!.id);
    await dispatch(ports, KEY_FOR.kunnskap, {
      action: "decide_new_ingredient",
      input: {
        taskId: task!.id,
        claimToken: TOKEN,
        choice: "merge",
        target: "lok",
        rationale: RATIONALE,
      },
    });
    stored.push(decision("ing-rodlok", "approved_new"));
    const [check] = find("quality_check", id("ing-rodlok"));
    claim(check!.id);
    const result = await dispatch(ports, KEY_FOR.kontroll, {
      action: "review_new_ingredient",
      input: { taskId: check!.id, claimToken: TOKEN, verdict: "approve", reason: RATIONALE },
    });
    expect(result).toMatchObject({ ok: false, code: "not_pending" });
    expect(stored).toHaveLength(1);
  });

  it("uten port svarer handlingene unavailable", async () => {
    const { ports } = fakePorts();
    expect(
      await dispatch(ports, KEY_FOR.les, {
        action: "new_ingredient_candidates",
        input: { ingredient: "x" },
      }),
    ).toMatchObject({ code: "unavailable" });
  });
});
