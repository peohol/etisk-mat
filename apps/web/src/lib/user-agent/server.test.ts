import { describe, expect, it, vi } from "vitest";
import { handleMcpMessage } from "@etisk-mat/mcp";
import { RecipeStep, type UserPreferences } from "@etisk-mat/domain";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { publishedIngredients } from "@/data/published-ingredients";
import { exclusionsOf, partitionByExclusions } from "@/lib/exclusions";
import {
  committedRecipeView,
  committedSiteRecipes,
  committedSiteViews,
} from "@/lib/committed-basis";
import { plannedSides } from "@/lib/meal-calendar/sides";
import { pipelineRecipeView } from "@/lib/recipe-data";
import { recipeViews } from "@/lib/recipe-data.fixtures";
import { DEFAULT_FILTERS, SORT_OPTIONS, filterRecipes, sortRecipes } from "@/lib/recipe-list";
import { toRecipeListItem } from "@/lib/search-data";
import { DEFAULT_PREFERENCES } from "@/lib/preferences/types";
import { createMenuData } from "./menu-data";
import { createMenuServer } from "./server";

/* Kjøres mot de ekte oppskriftene i repoet. Forventede retter er lest av oppskriftene, ikke av verktøyene. */

const SPINACH = "ing-spinat";
const CORIANDER = "ing-mvt-koriander";
const SPINACH_PASTA = "recipe-pasta-med-spinat-og-pekannotter";
const LENTIL_STEW = "recipe-rod-linsegryte";
const LENTIL_SOUP = "recipe-rod-linsesuppe";
const TOMATO_SOUP = "recipe-krydret-tomatsuppe";
const TABBOULEH = "recipe-tabbouleh";
const RICE_AND_BEANS = "recipe-ris-med-svarte-bonner-tomat-og-chili";
const FALAFEL = "recipe-falafel";
const PORRIDGE = "recipe-havregrot";

type Saved = Pick<UserPreferences, "ingredients" | "recipeFilters" | "pantryIngredientIds">;
const saved = (
  ingredients: Partial<Saved["ingredients"]> = {},
  pantryIngredientIds: string[] = [],
): Saved => ({
  ...DEFAULT_PREFERENCES,
  ingredients: { ...DEFAULT_PREFERENCES.ingredients, ...ingredients },
  pantryIngredientIds,
});

const source = {
  recipeById: new Map(committedSiteRecipes().map((recipe) => [recipe.id, recipe])),
  viewOf: committedRecipeView,
};
const serverFor = (preferences: Saved | null, recipes = recipeViews) =>
  createMenuServer(
    async () =>
      createMenuData({
        recipes,
        ingredients: publishedIngredients.map(({ id, canonicalName, category }) => ({
          id,
          name: canonicalName,
          category,
          aliases: [],
        })),
        saved: preferences,
        sidesFor: async ({ ingredients }) => plannedSides(source, exclusionsOf(ingredients)),
      }),
    async () => "not_allowed",
  );

async function raw(name: string, args: unknown, server = serverFor(null)) {
  const response = await handleMcpMessage(server, {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name, arguments: args },
  });
  const { content, isError } = (
    response as { result: { content: { text: string }[]; isError: boolean } }
  ).result;
  return { text: content[0]!.text, isError };
}
async function call(
  name: string,
  args: unknown,
  server?: ReturnType<typeof serverFor>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any> {
  const { text, isError } = await raw(name, args, server);
  expect(isError, text).toBe(false);
  return JSON.parse(text);
}
const ids = (result: { recipes: { id: string }[] }) => result.recipes.map(({ id }) => id);
/** Alle treffene, side for side, så testene ikke avhenger av hvor mange oppskrifter katalogen har. */
async function searchAll(args: object, server = serverFor(null)) {
  const limit = 25;
  const search = (offset: number) => call("search_recipes", { ...args, limit, offset }, server);
  const first = await search(0);
  const recipes = [...first.recipes];
  while (recipes.length < first.total) {
    const next = await search(recipes.length);
    expect(next.total).toBe(first.total);
    expect(next.recipes.length).toBe(Math.min(limit, first.total - recipes.length));
    recipes.push(...next.recipes);
  }
  return { ...first, recipes };
}
const spinachPasta = async () => {
  const result = await searchAll({ useIngredientIds: [SPINACH] });
  return result.recipes.find(({ id }: { id: string }) => id === SPINACH_PASTA);
};

describe("verktøylista", () => {
  it("merker de to verktøyene som endrer noe, krever innloggingen og er kort", async () => {
    const tools = await serverFor(null).listTools();
    expect(tools.map(({ name }) => name).sort()).toEqual([
      "change_calendar",
      "check_menu",
      "find_ingredients",
      "get_calendar",
      "get_filters",
      "get_my_food_profile",
      "get_recipes",
      "propose_dinners",
      "search_recipes",
      "undo_calendar_change",
    ]);
    for (const tool of tools) {
      const writes = ["change_calendar", "undo_calendar_change"].includes(tool.name);
      expect(tool.annotations).toMatchObject({ readOnlyHint: !writes, destructiveHint: writes });
      expect(tool.securitySchemes).toEqual([{ type: "oauth2", scopes: ["meny.les"] }]);
      // Ingen verktøy tar imot en bruker. Den kommer bare fra tokenet.
      const { properties } = tool.inputSchema as { properties: Record<string, unknown> };
      expect(Object.keys(properties).join()).not.toMatch(/user|bruker|mail|konto/i);
    }
    expect(JSON.stringify(tools).length).toBeLessThan(18_000);
  });

  it("slipper ikke til redaksjonelle handlinger eller ukjente felt", async () => {
    expect((await raw("overview", {})).isError).toBe(true);
    expect((await raw("submit_image", {})).isError).toBe(true);
    expect((await raw("get_my_food_profile", { userId: "en-annen" })).isError).toBe(true);
  });
});

describe("search_recipes", () => {
  it("gir de samme treffene i samme rekkefølge som nettstedet", async () => {
    const preferences = saved({ excludedAllergens: ["egg"], excludedIngredientIds: [CORIANDER] });
    const categories = { meals: ["middag" as const], servingRoles: [], dishTypes: [] };
    const items = recipeViews.map(toRecipeListItem);
    const { matching } = filterRecipes(items, {
      query: "",
      filters: { ...DEFAULT_FILTERS, categories, minHealth: 50 },
      exclusion: preferences.ingredients,
      showExcluded: false,
    });
    const { visible, hidden } = partitionByExclusions(matching, preferences.ingredients);
    const expected = sortRecipes(visible, "health", "desc", null).map(({ title }) => title);
    expect(expected.length).toBeGreaterThan(3);

    const result = await searchAll(
      { meals: ["middag"], minHealth: 50, sort: "health" },
      serverFor(preferences),
    );
    expect(result.recipes.map(({ title }: { title: string }) => title)).toEqual(expected);
    expect(result.total).toBe(expected.length);
    expect(result.hiddenByProfile ?? 0).toBe(hidden.length);
  });

  it("sorterer «Mest for pengene» som nettstedet, og forstår de gamle valgene uten å tilby dem", async () => {
    // Rettene i repoet har ikke priser. Dette grunnlaget har dem.
    const views = committedSiteViews();
    const expected = sortRecipes(views.map(toRecipeListItem), "value-for-money", "desc", null).map(
      ({ id }) => id,
    );
    const server = serverFor(null, views);
    for (const sort of ["value-for-money", "ratio-ethics", "ratio-welfare"])
      expect(ids(await searchAll({ sort }, server))).toEqual(expected);

    const tools = await server.listTools();
    const { properties } = tools.find(({ name }) => name === "search_recipes")!.inputSchema as {
      properties: { sort: { enum: string[]; default: string } };
    };
    expect(properties.sort.default).toBe("relevance");
    expect(properties.sort.enum).toEqual([
      ...SORT_OPTIONS.map(([key]) => key).filter((key) => key !== "rating"),
      "at-home",
    ]);
    expect(properties.sort.enum.filter((key) => key.startsWith("ratio-"))).toEqual([]);
  });

  it("filtrerer og sorterer på dyrevelferd", async () => {
    const search = { sort: "welfare", sortDirection: "asc", limit: 25 };
    const all = await call("search_recipes", search, serverFor(saved({})));
    const strict = await call(
      "search_recipes",
      { ...search, minWelfare: 90 },
      serverFor(saved({})),
    );
    expect(strict.total).toBeGreaterThan(0);
    expect(strict.total).toBeLessThan(all.total);
  });

  it("skjuler det profilen unngår, og viser det bare når det bes om uttrykkelig", async () => {
    const server = serverFor(saved({ excludedAllergens: ["melk"] }));
    const search = { query: "tomatsuppe" };
    expect(ids(await searchAll(search, server))).not.toContain(TOMATO_SOUP);
    expect(ids(await searchAll({ ...search, ignoreProfile: true }, server))).toContain(TOMATO_SOUP);
  });

  it("sier hvor mange som mangler tid, og hva som gir flere treff", async () => {
    // Veganske hovedretter uten oppgitt tid. Bare disse, for moreWithout gis bare når treffene er få.
    const untimed = recipeViews.filter(({ id }) =>
      [LENTIL_STEW, LENTIL_SOUP, FALAFEL].includes(id),
    );
    const result = await call(
      "search_recipes",
      { diet: "vegansk", servingRoles: ["hovedrett"], maxTotalMinutes: 30 },
      serverFor(null, untimed),
    );
    expect(result.leftOutAsUnknown.maxTotalMinutes).toBe(3);
    expect(result.moreWithout.maxTotalMinutes).toBe(3);
  });

  it("finner retter med spinat og stopper på en id som ikke finnes", async () => {
    const { recipes } = await searchAll({ useIngredientIds: [SPINACH] });
    expect(ids({ recipes })).toContain(SPINACH_PASTA);
    expect(ids({ recipes })).not.toContain(LENTIL_SOUP);
    for (const { uses } of recipes) expect(uses).toEqual(["Spinat"]);
    const wrong = await raw("search_recipes", { avoidIngredientIds: ["ing-koriandr"] });
    expect(wrong).toMatchObject({ isError: true });
    expect(wrong.text).toContain("ing-koriandr");
  });

  it("rangerer etter det brukeren har hjemme, uten å si noe om mengden", async () => {
    const server = serverFor(saved({}, [SPINACH, "ing-mvt-lok"]));
    const { recipes } = await searchAll({ sort: "at-home" }, server);
    const pasta = recipes.find(({ id }: { id: string }) => id === SPINACH_PASTA);
    expect(pasta.hasAtHome.sort()).toEqual(["Løk", "Spinat"]);
    expect(pasta.missing).toContain("Pasta");
    // Dekningen er synkende: andelen av varene brukeren har.
    const share = recipes.map(
      ({ hasAtHome, missing }: { hasAtHome: string[]; missing: string[] }) =>
        hasAtHome.length / (hasAtHome.length + missing.length),
    );
    expect(share).toEqual([...share].sort((x, y) => y - x));
    expect(share[0]).toBeGreaterThan(0);
  });

  it("gir skårene som bånd med et omtrentlig tall", async () => {
    const { recipes } = await searchAll({});
    const texts: string[] = recipes.flatMap(({ scores }: { scores: object }) =>
      Object.values(scores),
    );
    for (const text of texts) {
      const [, band, value] = /^(.+) \(ca\. (\d+)\)$/.exec(text) ?? [text, text];
      if (value === undefined) expect(band).toBe("ikke vurdert");
      else if (band !== "foreløpig") {
        // Grensene på nettstedet: god fra 65, middels fra 40. Avrundingen kan løfte tallet til grensa.
        expect(Number(value) >= 65 ? ["god", "middels"] : ["middels", "lav"]).toContain(band);
      }
    }
    expect(texts.some((text) => text.startsWith("god (ca. "))).toBe(true);
  });

  it("merker foreløpige skårer og manglende priser i selve verdien", async () => {
    const pasta = await spinachPasta();
    expect(pasta.scores.welfare).toContain("foreløpig");
    expect(pasta.pricePerServing).toBe("ukjent");
    expect(pasta.totalTime).toBe("ukjent");
  });
});

describe("get_my_food_profile og find_ingredients", () => {
  it("viser valgene med navn, også når en vare er tatt ut", async () => {
    const server = serverFor(
      saved({ excludedAllergens: ["egg"], excludedIngredientIds: [CORIANDER, "ing-borte"] }, [
        SPINACH,
      ]),
    );
    const profile = await call("get_my_food_profile", {}, server);
    expect(profile.avoid.allergens).toEqual([{ id: "egg", name: "Egg" }]);
    expect(profile.avoid.ingredients).toEqual([
      { id: CORIANDER, name: "Koriander" },
      { id: "ing-borte", name: "en vare vi ikke lenger har" },
    ]);
    expect(profile.atHome.items).toEqual([{ id: SPINACH, name: "Spinat" }]);
    expect((await call("get_my_food_profile", {})).note).toContain("ikke lagret");
  });

  it("gir ønsket porsjonsstørrelse for seg, så den ikke leses som et filter", async () => {
    const preferences = saved();
    const { portionSize, usualFilters } = await call(
      "get_my_food_profile",
      {},
      serverFor({
        ...preferences,
        recipeFilters: { ...preferences.recipeFilters, targetKcal: 800 },
      }),
    );
    expect(portionSize).toMatchObject({ targetKcalPerMeal: 800 });
    expect(portionSize.note).toContain("ikke tilpasset");
    expect(usualFilters).toEqual({});
  });

  it("gir porsjoner etter det faste kcal-målet i alle verktøyene", async () => {
    const aubergine = "recipe-auberginepanne-med-kikerter-og-brokkoli";
    const preferences = saved();
    const server = serverFor(
      {
        ...preferences,
        recipeFilters: {
          ...preferences.recipeFilters,
          targetKcal: 600,
          applyTargetKcalAsDefault: true,
        },
      },
      committedSiteViews(),
    );
    const args = { ids: [aubergine], include: ["nutrition"], servings: 2 };
    const [recipe] = await call("get_recipes", args, server);
    expect(recipe.energyPerServing).toContain("ca. 600 kcal");
    // Regnet av mengdene, som er avrundet til noe man kan måle opp.
    const energy = Number(/\d+/u.exec(recipe.nutrition.perServing.Energi)![0]);
    expect(energy).toBeGreaterThan(560);
    expect(energy).toBeLessThan(640);
    const { meals } = await call("check_menu", { menu: [{ recipeId: aubergine }] }, server);
    expect(meals[0].energyPerServing).toBe(recipe.energyPerServing);
  });

  it("finner varer på navn", async () => {
    const found = await call("find_ingredients", { names: ["Spinat", "enhjørning"] });
    const withSpinach = await call("search_recipes", { useIngredientIds: [SPINACH] });
    expect(found.Spinat[0]).toMatchObject({ id: SPINACH, recipes: withSpinach.total });
    expect(found["enhjørning"]).toEqual([]);
  });
});

describe("get_filters", () => {
  it("lister filtrene fra registeret med antall fra oppskriftene", async () => {
    const { recipeCount, categories, noDataAbout } = await call("get_filters", {});
    expect(recipeCount).toBe(recipeViews.length);
    const mains = recipeViews.filter((view) => view.categories?.servingRoles.includes("hovedrett"));
    expect(categories.servingRoles.hovedrett).toBe(`Hovedrett (${mains.length})`);
    expect(noDataAbout.join()).toContain("aktiv tid");
  });
});

describe("get_recipes", () => {
  it("regner mengdene om til porsjonene det bes om, og henter bare delene det bes om", async () => {
    // Linsegryta har 250 g røde linser til 4 porsjoner. Til 2 er det 125 g, som vises med to gjeldende siffer.
    const lentils = async (servings: number) => {
      const [recipe] = await call("get_recipes", { ids: [LENTIL_STEW], servings });
      return recipe.ingredients.map(({ text }: { text: string }) => text).join();
    };
    expect(await lentils(4)).toContain("250 g tørkede røde linser");
    expect(await lentils(2)).toContain("125 g tørkede røde linser");
    const [four] = await call("get_recipes", { ids: [LENTIL_STEW] });
    expect(four.ingredients).toBeDefined();
    expect(four.steps).toBeUndefined();
    expect((await raw("get_recipes", { ids: ["finnes-ikke"] })).text).toContain("finnes-ikke");
  });

  it("gir de veiledede stegene, som ikke nevner en fjernet ingrediens (#773)", async () => {
    // Faste steg: en ingrediens er tatt ut, men står igjen i den eldre stegteksten ved siden av de veiledede stegene.
    const guided = ["Dekk bulguren med kokende vann.", "Rør inn sitronsaft og olivenolje."];
    const tabbouleh = pipelineRecipeView({
      ...loadFallbackRecipes().find(({ id }) => id === TABBOULEH)!,
      steps: ["Bland bulgur, olivenolje og oliven."],
      structuredSteps: [
        RecipeStep.parse({
          id: "gather",
          order: 0,
          kind: "gather_ingredients",
          text: "Finn frem ingrediensene.",
        }),
        ...guided.map((text, index) =>
          RecipeStep.parse({ id: `s-${index}`, order: index + 1, kind: "combine", text }),
        ),
      ],
    });
    const [{ steps }] = await call(
      "get_recipes",
      { ids: [TABBOULEH], include: ["steps"] },
      serverFor(null, [tabbouleh]),
    );
    expect(steps).toEqual(guided);
  });

  it("sier hvor mye som er igjen uten væske, som nettsiden (#910)", async () => {
    // 15 oz er 425 g, og en norsk boks er 380 g. 380 × 0,61 = 232 g bønner. Halvparten av 425 g er 200 g, og 122 g uten
    // væske. Anslaget vises med to gjeldende siffer.
    const texts = async (servings: number) => {
      const [recipe] = await call("get_recipes", { ids: [RICE_AND_BEANS], servings });
      return recipe.ingredients.map(({ text }: { text: string }) => text);
    };
    const full = recipeViews.find(({ id }) => id === RICE_AND_BEANS)!.servings;
    expect(await texts(full)).toContain(
      "1 boks (à 380 g) hermetiske svarte bønner (hell av væsken; ca. 230 g uten væske)",
    );
    expect((await texts(full / 2)).join()).toContain("ca. 120 g uten væske");
  });

  it("gir ikke ut en oppskrift som ikke er synlig", async () => {
    const visible = recipeViews.filter(({ id }) => id !== LENTIL_STEW);
    const server = serverFor(null, visible);
    expect((await raw("get_recipes", { ids: [LENTIL_STEW] }, server)).isError).toBe(true);
    expect((await raw("check_menu", { menu: [{ recipeId: LENTIL_STEW }] }, server)).text).toContain(
      "Ukjente oppskrifter",
    );
  });
});

describe("check_menu: planens eksempel", () => {
  // Uke 1 i 2027: mandag 4. til søndag 10. januar.
  const day = (offset: number) => `2027-01-${String(4 + offset).padStart(2, "0")}`;
  const server = serverFor(saved({ excludedIngredientIds: [CORIANDER] }, ["ing-mvt-lok"]));
  const requirements = [
    { kind: "use_ingredients", level: "krav", ingredientIds: [SPINACH], by: day(2) },
    { kind: "diet", level: "krav", diet: "vegetarisk", min: 3 },
    { kind: "no_repeats", level: "onske" },
  ];
  const menu = [SPINACH_PASTA, LENTIL_STEW, LENTIL_SOUP, TOMATO_SOUP].map((recipeId, index) => ({
    date: day(index),
    recipeId,
    servings: 4,
  }));
  const pizza = { date: day(4), title: "Fredagspizza" };
  const statusOf = (result: { results: { kind: string; status: string }[] }, kind: string) =>
    result.results.find((item) => item.kind === kind)?.status;

  it("kontrollerer krav, profil og ønsker", async () => {
    const result = await call("check_menu", { menu, requirements }, server);
    expect(statusOf(result, "use_ingredients")).toBe("oppfylt");
    expect(statusOf(result, "diet")).toBe("oppfylt");
    expect(statusOf(result, "no_repeats")).toBe("oppfylt");
    expect(result.results[0]).toMatchObject({
      kind: "avoid_ingredients",
      label: "Fra matprofilen",
    });
  });

  it("bekrefter ikke kravene for et måltid vi ikke kjenner, og endrer det ikke", async () => {
    const result = await call("check_menu", { menu: [...menu, pizza], requirements }, server);
    expect(statusOf(result, "avoid_ingredients")).toBe("uavklart");
    expect(result.status).toBe("uavklart");
    expect(result.meals.at(-1).meal).toBe(`fredag ${day(4)}: Fredagspizza`);
  });

  it("finner et brutt krav og en konflikt", async () => {
    const late = menu.map((entry, index) => ({ ...entry, date: day(6 - index) }));
    const broken = await call("check_menu", { menu: late, requirements }, server);
    expect(statusOf(broken, "use_ingredients")).toBe("brutt");
    expect(broken.status).toBe("brutt");

    const conflict = await call(
      "check_menu",
      {
        menu,
        requirements: [{ kind: "use_ingredients", level: "krav", ingredientIds: [CORIANDER] }],
      },
      server,
    );
    expect(conflict.conflicts).toEqual(["Koriander skal både brukes og unngås."]);
  });

  it("regner med tilbehøret middagen får i kalenderen, og bytter det som brukeren unngår", async () => {
    // Linsesuppen er uten gluten, men serveres med 80 g brød per person til middag, eller med ris.
    const args = {
      menu: [{ date: day(0), recipeId: LENTIL_SOUP, servings: 4, meal: "middag" }],
      requirements: [{ kind: "avoid_allergens", level: "krav", allergens: ["gluten"] }],
      shoppingDates: [day(0)],
    };
    const result = await call("check_menu", args, serverFor(null));
    expect(result.meals[0].servedWith).toEqual(["brød"]);
    expect(statusOf(result, "avoid_allergens")).toBe("brutt");
    // 4 × 80 g = 320 g, rundet til praktisk mengde.
    expect(result.shopping[day(0)].buy.join("\n")).toMatch(/^Loff: 300 g$/mu);

    const glutenFree = serverFor(saved({ excludedAllergens: ["gluten"] }));
    const safe = await call("check_menu", args, glutenFree);
    expect(safe.meals[0].servedWith).toEqual(["ris"]);
    expect(statusOf(safe, "avoid_allergens")).toBe("oppfylt");
    expect(safe.shopping[day(0)].buy.join()).not.toContain("Loff");
  });

  it("deler varene på handledagene, summerer dem og skiller ut det brukeren har", async () => {
    const twoStews = [
      { date: day(0), recipeId: LENTIL_STEW, servings: 4 },
      { date: day(1), recipeId: LENTIL_STEW, servings: 2 },
      { date: day(4), recipeId: PORRIDGE },
    ];
    const { shopping } = await call(
      "check_menu",
      { menu: twoStews, shoppingDates: [day(3), day(0)] },
      server,
    );
    expect(Object.keys(shopping)).toEqual([day(0), day(3)]);
    // 250 g + 125 g = 375 g.
    expect(shopping[day(0)].buy).toContain("Tørkede røde linser: 375 g");
    expect(shopping[day(0)].checkAtHome.join()).toContain("Løk");
    expect(shopping[day(0)].buy.join()).not.toContain("Løk");
  });

  it("viser energien og sier fra når en rett hører til et annet måltid, uten å felle menyen", async () => {
    const { status, meals } = await call("check_menu", {
      menu: [
        { meal: "middag", recipeId: PORRIDGE },
        { meal: "middag", recipeId: LENTIL_SOUP },
      ],
    });
    expect(status).toBe("oppfylt");
    expect(meals[0].note).toMatch(/^Retten er kategorisert som .*frokost/);
    expect(meals[1]).not.toHaveProperty("note");
    for (const { energyPerServing } of meals) {
      expect(energyPerServing).toMatch(/^(ukjent|ca\. \d+ kcal( \(anslag\))?)$/);
    }
  });

  it("sier fra når profilen ikke er kontrollert, og avviser ufullstendige krav", async () => {
    const ignored = await call("check_menu", { menu, ignoreProfile: true }, server);
    expect(ignored.note).toContain("ikke kontrollert");
    expect(ignored.results).toEqual([]);
    const invalid = await raw("check_menu", {
      menu,
      requirements: [{ kind: "diet", level: "krav" }],
    });
    expect(invalid).toMatchObject({ isError: true });
    expect(invalid.text).toContain("diet");
  });
});

it("skjuler en intern feil for agenten og logger ikke innholdet i kallet", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const server = createMenuServer(
    async () => {
      throw new TypeError("intern detalj\n    at melk");
    },
    async () => "not_allowed",
  );
  const result = await raw("find_ingredients", { names: ["hemmelig allergi"] }, server);
  expect(result.isError).toBe(true);
  expect(result.text).not.toContain("intern detalj");
  const logged = JSON.stringify(log.mock.calls);
  for (const secret of ["hemmelig allergi", "intern detalj", "melk"]) {
    expect(logged).not.toContain(secret);
  }
  // Nok til å finne feilen.
  expect(logged).toContain("find_ingredients");
  expect(logged).toContain("TypeError");
  expect(logged).toContain("server.test.ts");
  log.mockRestore();
});
