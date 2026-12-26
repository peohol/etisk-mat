import { describe, expect, it } from "vitest";
import type { Ingredient } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { dispatch } from "./dispatch";
import { corpusIngredientIdentity } from "./ingredientLookup";
import type { IngredientNamePort, IngredientSearchTerm } from "./ingredientNames";
import type { NewIngredientPort } from "./newIngredients";
import type { PricePort } from "./priceActions";
import { fakePorts, KEY_FOR, memoryQueue } from "./testPorts";

const TOKEN = "5d2f0c1a-7b3e-4f6a-9c8d-1e2f3a4b5c6d";
const RATIONALE = "Butikkene skriver navnet slik på varene sine.";
const mapId = createFixtureIdToUuidMapper();

function ingredient(fixtureId: string, name: string, status = "needs_review"): Ingredient {
  return {
    id: mapId(fixtureId),
    slug: fixtureId.replace(/^ing-(mvt-)?/, ""),
    canonicalName: name,
    category: "annet",
    status,
    evidenceIds: [],
    isExampleData: false,
  } as unknown as Ingredient;
}

const VINEDDIK = "ing-mvt-vineddik";
const INGREDIENTS = [
  ingredient(VINEDDIK, "Vineddik"),
  ingredient("ing-mvt-kajennepepper", "Kajennepepper"),
  ingredient("ing-mvt-lok", "Løk"),
  ingredient("ing-utkast", "Uavklart utkast", "draft"),
];

function setup() {
  const base = fakePorts();
  const aliases: Array<{ ingredientId: string; alias: string }> = [];
  const searchTerms: IngredientSearchTerm[] = [];
  const searched: string[][] = [];
  const { queue, tasks, claim } = memoryQueue(base.ports.queue);
  const ports = {
    ...base.ports,
    ingredientIdentity: corpusIngredientIdentity,
    queue,
    content: {
      ...base.ports.content,
      listIngredients: async () => INGREDIENTS,
      listAliases: async () => aliases,
    },
    newIngredients: {
      listDecisions: async () => [],
      addAlias: async (input) => {
        aliases.push(input);
        return { ok: true, created: true };
      },
    } as Partial<NewIngredientPort> as NewIngredientPort,
    ingredientNames: {
      listSearchTerms: async () => searchTerms,
      addSearchTerm: async ({ ingredientId, term }) => {
        searchTerms.push({ ingredientId, term });
      },
    } satisfies IngredientNamePort,
    prices: {
      findIngredient: async (key) =>
        key === "vineddik" ? { id: VINEDDIK, slug: "vineddik", name: "Vineddik" } : null,
      currentPrice: async () => null,
      searchCandidates: async ({ queries }) => {
        searched.push([...queries]);
        return {
          ok: true,
          ingredient: { id: VINEDDIK, slug: "vineddik", name: "Vineddik" },
          candidates: [],
          productsFound: 0,
          searches: queries.map((query) => ({ query, productsFound: 0, moreInKassalapp: false })),
          skippedQueries: [],
        };
      },
    } as Partial<PricePort> as PricePort,
  };
  const propose = (input: object, key = KEY_FOR.kunnskap) =>
    dispatch(ports, key, {
      action: "propose_ingredient_name",
      input: { ingredient: "vineddik", rationale: RATIONALE, ...input },
    });
  const review = (taskId: string, verdict: "approve" | "reject", key = KEY_FOR.kontroll) =>
    dispatch(ports, key, {
      action: "review_ingredient_name",
      input: { taskId, claimToken: TOKEN, verdict, reason: RATIONALE },
    });
  /** Foreslår og kontrollerer ett navn. */
  const add = async (input: object, verdict: "approve" | "reject" = "approve") => {
    const proposed = await propose(input);
    if (!proposed.ok) throw new Error(proposed.message);
    const taskId = (proposed.data as { qualityCheckTaskId: string }).qualityCheckTaskId;
    claim(taskId);
    return review(taskId, verdict);
  };
  return { ports, aliases, searchTerms, searched, tasks, claim, propose, review, add };
}

describe("navn på eksisterende ingredienser (#638)", () => {
  it("ingenting lagres før kontrollen, og den som foreslår kan ikke godkjenne", async () => {
    const { propose, review, claim, aliases, searchTerms, tasks } = setup();
    expect(await propose({ name: "Rødvinseddik", kind: "search_term" }, KEY_FOR.les)).toMatchObject(
      { code: "forbidden" },
    );
    const proposed = await propose({ name: " Rødvinseddik ", kind: "search_term" });
    expect(proposed).toMatchObject({
      ok: true,
      data: { ingredient: { id: VINEDDIK }, name: "rødvinseddik" },
    });
    const [task] = [...tasks.values()];
    expect(task).toMatchObject({
      kind: "quality_check",
      subjectId: VINEDDIK,
      payload: { reviewWith: "review_ingredient_name", kind: "search_term" },
    });
    claim(task!.id);
    expect(await review(task!.id, "approve", KEY_FOR.kunnskap)).toMatchObject({
      code: "forbidden",
    });
    expect([aliases, searchTerms]).toEqual([[], []]);
    expect(await review(task!.id, "approve")).toMatchObject({ ok: true });
    expect(tasks.get(task!.id)?.status).toBe("done");
  });

  it("søkeord lagres aldri som synonym, og synonym aldri som søkeord", async () => {
    const { add, aliases, searchTerms } = setup();
    await add({ name: "rødvinseddik", kind: "search_term" });
    expect(aliases).toEqual([]);
    expect(searchTerms).toEqual([{ ingredientId: mapId(VINEDDIK), term: "rødvinseddik" }]);
    await add({ ingredient: "kajennepepper", name: "cayennepepper", kind: "synonym" });
    expect(aliases).toEqual([
      { ingredientId: mapId("ing-mvt-kajennepepper"), alias: "cayennepepper" },
    ]);
    expect(searchTerms).toHaveLength(1);
  });

  it("underkjent navn lagres ikke", async () => {
    const { add, aliases, searchTerms } = setup();
    expect(await add({ name: "eddik", kind: "synonym" }, "reject")).toMatchObject({ ok: true });
    expect([aliases, searchTerms]).toEqual([[], []]);
  });

  it("et synonym kan ikke være navnet på en annen ingrediens, men et søkeord kan", async () => {
    const { propose } = setup();
    expect(await propose({ name: "løk", kind: "synonym" })).toMatchObject({ code: "name_taken" });
    expect(await propose({ name: "løk", kind: "search_term" })).toMatchObject({ ok: true });
  });

  it("navnet sjekkes på nytt ved godkjenning", async () => {
    const { ports, propose, review, claim, aliases } = setup();
    const proposed = await propose({ name: "eddik", kind: "synonym" });
    const { qualityCheckTaskId } = (proposed as { data: { qualityCheckTaskId: string } }).data;
    claim(qualityCheckTaskId);
    ports.content.listIngredients = async () => [
      ...INGREDIENTS,
      ingredient("ing-mvt-eddik", "Eddik"),
    ];
    expect(await review(qualityCheckTaskId, "approve")).toMatchObject({ code: "name_taken" });
    expect(aliases).toEqual([]);
  });

  it("kjente navn, ventende navn og uavklarte utkast avvises eller gjenbrukes", async () => {
    const { propose, add, tasks } = setup();
    expect(await propose({ name: "Vineddik", kind: "search_term" })).toMatchObject({
      code: "name_known",
    });
    expect(
      await propose({ ingredient: "utkast", name: "noe annet", kind: "synonym" }),
    ).toMatchObject({ code: "invalid_target" });
    await propose({ name: "eddik", kind: "synonym" });
    expect(await propose({ name: "Eddik", kind: "synonym" })).toMatchObject({ ok: true });
    expect(await propose({ name: "eddik", kind: "search_term" })).toMatchObject({
      code: "review_pending",
    });
    expect(tasks.size).toBe(1);
    await add({ name: "rødvinseddik", kind: "search_term" });
    expect(await propose({ name: "Rødvinseddik", kind: "search_term" })).toMatchObject({
      code: "name_known",
    });
  });

  it("price_candidates uten query søker på navn, synonymer og søkeord; get_ingredient skiller dem", async () => {
    const { ports, add, searched } = setup();
    await add({ name: "rødvinseddik", kind: "search_term" });
    await add({ name: "eddik av vin", kind: "synonym" });
    const candidates = await dispatch(ports, KEY_FOR.kunnskap, {
      action: "price_candidates",
      input: { ingredient: "vineddik" },
    });
    expect(candidates).toMatchObject({ ok: true });
    expect(searched).toEqual([["Vineddik", "eddik av vin", "rødvinseddik"]]);
    const shown = await dispatch(ports, KEY_FOR.les, {
      action: "get_ingredient",
      input: { ingredient: "vineddik" },
    });
    expect(shown).toMatchObject({
      ok: true,
      data: { aliases: ["eddik av vin"], searchTerms: ["rødvinseddik"] },
    });
    // Synonymet finner ingrediensen i vanlig søk, søkeordet gjør det ikke.
    const search = (query: string) =>
      dispatch(ports, KEY_FOR.les, { action: "search", input: { query } });
    expect(JSON.stringify(await search("eddik av vin"))).toContain("vineddik");
    expect(JSON.stringify(await search("rødvinseddik"))).not.toContain(VINEDDIK);
  });
});
