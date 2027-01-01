import { describe, expect, it } from "vitest";
import {
  MenuEntry,
  MenuRequirement,
  checkMenu,
  weekdayOf,
  type MenuRecipe,
  type MenuRequirement as Requirement,
} from "./menuCheck";
import { recipeDietOf } from "./animalOrigin";

/* Fasiten under er satt for hånd ut fra planen (docs/plans/maltidsplanlegging-og-bruker-mcp.md). */

const NAMES: Record<string, string> = {
  spinat: "Spinat",
  koriander: "Koriander",
  torsk: "Torsk",
  linser: "Linser",
};

const recipe = (id: string, overrides: Partial<MenuRecipe> = {}): MenuRecipe => ({
  id,
  title: id,
  ingredients: [],
  allergens: { certain: [], varying: [], unknown: [] },
  diet: null,
  ingredientsKnown: true,
  dietCondition: null,
  scores: {},
  servings: 4,
  price: { low: 10, high: 20, complete: true },
  ...overrides,
});

const uses = (...ids: string[]) =>
  ids.map((id) => ({
    id,
    name: NAMES[id]!,
    category: id === "torsk" ? ("fisk_skalldyr" as const) : ("grønnsak" as const),
  }));

const RECIPES = [
  recipe("spinatpai", { diet: "vegetarisk", ingredients: uses("spinat"), totalTimeMinutes: 25 }),
  recipe("linsegryte", {
    diet: "vegansk",
    ingredients: uses("linser", "koriander"),
    totalTimeMinutes: 60,
  }),
  recipe("torsk", {
    ingredients: uses("torsk"),
    allergens: { certain: ["fisk"], varying: [], unknown: [] },
    scores: { health: { value: 70, preliminary: false } },
  }),
  recipe("wok", {
    dietCondition: "Vegansk hvis nudler er uten animalske ingredienser",
    allergens: {
      certain: [],
      varying: [{ name: "soyasaus", allergens: ["gluten"], text: "Soyasaus varierer." }],
      unknown: [],
    },
    scores: { health: { value: 90, preliminary: true } },
  }),
  recipe("karri", {
    allergens: { certain: [], varying: [], unknown: ["karripasta"] },
    price: { low: 15, high: 25, complete: false },
  }),
  recipe("gryte", { ingredientsKnown: false }),
];
const byId = new Map(RECIPES.map((item) => [item.id, item]));

/** Mandag 4. januar 2027 og dagene etter. */
const day = (offset: number) => `2027-01-0${4 + offset}`;
const menu = (...ids: string[]) =>
  ids.map((recipeId, i): MenuEntry => ({ date: day(i), recipeId }));
const PIZZA: MenuEntry = { date: day(4), title: "Fredagspizza" };

/** Oppslaget `checkMenu` trenger, når retten er den samme til alle måltider. */
const recipeIn =
  (recipes: ReadonlyMap<string, MenuRecipe>) =>
  ({ recipeId = "" }: MenuEntry) =>
    recipes.get(recipeId);

type Loose = { kind: Requirement["kind"]; level?: "krav" | "onske" } & Record<string, unknown>;
const run = (entries: MenuEntry[], ...requirements: Loose[]) =>
  checkMenu(
    entries,
    requirements.map((item) => MenuRequirement.parse({ level: "krav", ...item })),
    recipeIn(byId),
    (id) => NAMES[id],
  );
const one = (entries: MenuEntry[], requirement: Loose) => run(entries, requirement).results[0]!;

describe("allergener og ingredienser", () => {
  const noGluten: Loose = { kind: "avoid_allergens", allergens: ["gluten"] };

  it("bekrefter aldri når innholdet varierer eller er ukjent", () => {
    expect(one(menu("wok"), noGluten)).toMatchObject({
      status: "uavklart",
      findings: [{ entry: 0, reason: "Soyasaus varierer." }],
    });
    expect(one(menu("karri"), noGluten).status).toBe("uavklart");
    expect(one([PIZZA], noGluten).status).toBe("uavklart");
  });

  it("sier fra om et sikkert allergen, og minner om spor når ingenting er registrert", () => {
    expect(one(menu("spinatpai", "torsk"), { ...noGluten, allergens: ["fisk"] })).toMatchObject({
      status: "brutt",
      findings: [{ entry: 1, status: "brutt", reason: "Inneholder fisk." }],
    });
    const ok = one(menu("spinatpai"), noGluten);
    expect(ok.status).toBe("oppfylt");
    expect(ok.reason).toContain("Spor av allergener er ikke vurdert");
  });

  it("finner ingredienser og varegrupper som skal unngås", () => {
    expect(
      one(menu("linsegryte"), { kind: "avoid_ingredients", ingredientIds: ["koriander"] }),
    ).toMatchObject({ status: "brutt", findings: [{ reason: "Inneholder koriander." }] });
    expect(
      one(menu("torsk"), { kind: "avoid_ingredient_categories", categories: ["fisk_skalldyr"] })
        .status,
    ).toBe("brutt");
  });

  it("bekrefter ikke at noe mangler når en vare er ukjent, og sier hva som er kontrollert", () => {
    const requirements: Loose[] = [
      { kind: "avoid_ingredients", ingredientIds: ["koriander"] },
      { kind: "avoid_ingredient_categories", categories: ["kjøtt"] },
    ];
    for (const requirement of requirements) {
      const ok = one(menu("spinatpai"), requirement);
      expect(ok.status).toBe("oppfylt");
      expect(ok.reason).toContain("sammensatte varer");
      expect(one(menu("gryte"), requirement).status).toBe("uavklart");
    }
  });

  it("stopper på en feilskrevet ingrediens i stedet for å bekrefte den", () => {
    for (const kind of ["avoid_ingredients", "use_ingredients"] as const) {
      expect(() => run(menu("spinatpai"), { kind, ingredientIds: ["koriandr"] })).toThrow(
        "koriandr",
      );
    }
  });
});

describe("antall fiskemiddager", () => {
  const fish = { kind: "main_ingredient", ingredientCategory: "fisk_skalldyr" } as const;
  const dinners = new Map(
    [
      recipe("ovnsbakt torsk", { ingredients: uses("torsk"), mainIngredientIds: ["torsk"] }),
      // Litt torsk i en spinatpai gjør den ikke til en fiskemiddag.
      recipe("pai", { ingredients: uses("torsk", "spinat"), mainIngredientIds: ["spinat"] }),
      recipe("ikke vurdert", { ingredients: uses("torsk") }),
      recipe("suppe", { ingredients: uses("linser") }),
      recipe("ukjente varer", { ingredientsKnown: false }),
    ].map((item) => [item.id, item]),
  );
  const check = (ids: string[], rest: { min?: number; max?: number } = {}) =>
    checkMenu(
      menu(...ids),
      [{ ...fish, level: "krav", ...rest }],
      recipeIn(dinners),
      () => undefined,
    ).status;

  it("teller retter som er bygget rundt fisk, ikke alle som inneholder det", () => {
    expect(check(["ovnsbakt torsk"])).toBe("oppfylt");
    expect(check(["pai"])).toBe("brutt");
    expect(check(["ovnsbakt torsk", "pai", "suppe"], { min: 1 })).toBe("oppfylt");
    expect(check(["ovnsbakt torsk", "pai", "suppe"], { min: 2 })).toBe("brutt");
  });

  it("holder saken åpen når hovedråvaren ikke er vurdert, men ikke når retten er uten fisk", () => {
    expect(check(["ikke vurdert"])).toBe("uavklart");
    expect(check(["ukjente varer"])).toBe("uavklart");
    expect(check(["suppe"])).toBe("brutt");
    expect(check(["ikke vurdert", "suppe"], { max: 0 })).toBe("uavklart");
  });
});

describe("antall vegetarretter", () => {
  const atLeast = (min: number): Loose => ({ kind: "diet", diet: "vegetarisk", min });

  it("teller vegansk som vegetarisk, og lar usikre retter holde saken åpen", () => {
    const entries = menu("spinatpai", "linsegryte", "wok", "torsk");
    expect(one(entries, atLeast(2)).status).toBe("oppfylt");
    expect(one(entries, atLeast(3))).toMatchObject({
      status: "uavklart",
      findings: [{ entry: 2 }],
    });
    expect(one(entries, atLeast(4)).status).toBe("brutt");
  });

  it("forstår forbeholdene kostregelen faktisk gir", () => {
    const loaf = { canonicalName: "Loff", category: "korn" as const };
    const onlyLoaf = recipeDietOf([loaf]);
    const withMeat = recipeDietOf([loaf, { canonicalName: "Storfekjøtt", category: "kjøtt" }]);
    const verdict = ({ diet, condition }: typeof onlyLoaf, wanted: string) => {
      const item = recipe("x", { diet: diet ?? null, dietCondition: condition ?? null });
      return checkMenu(
        [{ recipeId: "x" }],
        [MenuRequirement.parse({ kind: "diet", level: "krav", diet: wanted })],
        recipeIn(new Map([["x", item]])),
        String,
      ).status;
    };
    expect(verdict(onlyLoaf, "vegetarisk")).toBe("oppfylt");
    expect(verdict(onlyLoaf, "vegansk")).toBe("uavklart");
    expect(verdict(withMeat, "vegetarisk")).toBe("brutt");
  });

  it("avgjør ikke kostmerket når en vare er ukjent", () => {
    const unknown = new Map([["x", recipe("x", { ingredientsKnown: false })]]);
    const requirement = MenuRequirement.parse({ kind: "diet", level: "krav", diet: "vegansk" });
    expect(checkMenu([{ recipeId: "x" }], [requirement], recipeIn(unknown), String).status).toBe(
      "uavklart",
    );
  });
});

describe("tid", () => {
  it("skiller aktiv tid fra samlet tid", () => {
    const active: Loose = { kind: "active_time", maxMinutes: 30 };
    expect(one(menu("spinatpai"), active).status).toBe("oppfylt");
    expect(one(menu("linsegryte"), active).status).toBe("uavklart");
    expect(one(menu("torsk"), active).status).toBe("uavklart");
    const total: Loose = { kind: "total_time", maxMinutes: 30 };
    expect(one(menu("linsegryte"), total).status).toBe("brutt");
    expect(one(menu("torsk"), total).status).toBe("uavklart");
  });

  it("prøver grensen mot det lengste anslaget, og lar det gå foran kildens tid", () => {
    const estimated = new Map([
      [
        "laks",
        recipe("laks", {
          totalTimeMinutes: 20,
          time: {
            activeMinutes: { low: 14, high: 21 },
            totalMinutes: { low: 30, high: 37 },
            advanceMinutes: 0,
            basis: "Ovnen 20 minutter, resten klargjøring.",
          },
        }),
      ],
    ]);
    const status = (kind: string, maxMinutes: number) =>
      checkMenu(
        [{ recipeId: "laks" }],
        [MenuRequirement.parse({ kind, maxMinutes, level: "krav" })],
        recipeIn(estimated),
        String,
      ).status;
    expect(status("total_time", 37)).toBe("oppfylt");
    expect(status("total_time", 35)).toBe("uavklart");
    expect(status("total_time", 25)).toBe("brutt");
    expect(status("active_time", 25)).toBe("oppfylt");
    expect(status("active_time", 20)).toBe("uavklart");
    expect(status("active_time", 10)).toBe("brutt");
  });

  it("sier fra når en rett innenfor grensen må forberedes i forveien", () => {
    const soaked = recipe("falafel", {
      time: {
        activeMinutes: { low: 20, high: 30 },
        totalMinutes: { low: 30, high: 45 },
        advanceMinutes: 720,
        basis: "Kikertene bløtlegges over natten.",
      },
    });
    for (const kind of ["total_time", "active_time"]) {
      const [result] = checkMenu(
        [{ recipeId: "falafel" }],
        [MenuRequirement.parse({ kind, maxMinutes: 45, level: "krav" })],
        recipeIn(new Map([["falafel", soaked]])),
        String,
      ).results;
      expect(result).toMatchObject({
        status: "oppfylt",
        findings: [{ entry: 0, reason: expect.stringContaining("12 timer i forveien") }],
      });
    }
  });

  it("gjelder bare de oppgitte ukedagene", () => {
    expect(weekdayOf("2027-01-04")).toBe("mandag");
    expect(weekdayOf("2027-01-10")).toBe("sondag");
    const entries = menu("spinatpai", "linsegryte");
    const on = (weekday: string): Loose => ({
      kind: "total_time",
      maxMinutes: 30,
      weekdays: [weekday],
    });
    expect(one(entries, on("mandag")).status).toBe("oppfylt");
    expect(one(entries, on("tirsdag")).status).toBe("brutt");
    expect(one(entries, on("sondag")).status).toBe("uavklart");
  });

  it("bekrefter ikke et krav om bestemte dager når et måltid mangler dato", () => {
    const requirement: Loose = { kind: "total_time", maxMinutes: 30, weekdays: ["mandag"] };
    const undated: MenuEntry = { recipeId: "linsegryte" };
    expect(one([...menu("spinatpai"), undated], requirement)).toMatchObject({
      status: "uavklart",
      findings: [{ entry: 1, reason: "Måltidet mangler dato." }],
    });
    // Et måltid som selv bryter kravet, er brutt uansett.
    expect(one([...menu("linsegryte"), undated], requirement).status).toBe("brutt");
  });

  it("lar et brudd stå når flere måltider ikke kan rette det opp", () => {
    // Mandagens torsk koster minst 40 kr og er én vegetarrett for lite.
    const entries: MenuEntry[] = [...menu("torsk"), { recipeId: "spinatpai" }];
    const monday = { weekdays: ["mandag"] };
    expect(one(entries, { kind: "max_price", nok: 39, ...monday }).status).toBe("brutt");
    expect(one(entries, { kind: "diet", diet: "vegetarisk", min: 1, ...monday }).status).toBe(
      "uavklart",
    );
    const dinner = recipe("middag", {
      categories: { meals: ["middag"], servingRoles: [], dishTypes: [] },
    });
    const atMost = MenuRequirement.parse({
      kind: "category",
      level: "krav",
      category: "middag",
      max: 0,
      ...monday,
    });
    const result = checkMenu(
      [{ date: day(0), recipeId: "middag" }, { recipeId: "middag" }],
      [atMost],
      recipeIn(new Map([["middag", dinner]])),
      () => undefined,
    );
    expect(result.status).toBe("brutt");
  });
});

describe("skår og pris", () => {
  it("regner foreløpige og manglende skårer som uavklart", () => {
    const health: Loose = { kind: "min_score", dimension: "health", value: 60 };
    expect(one(menu("torsk"), health).status).toBe("oppfylt");
    expect(one(menu("torsk"), { ...health, value: 71 }).status).toBe("brutt");
    expect(one(menu("wok"), health).status).toBe("uavklart");
    expect(one(menu("spinatpai"), health).status).toBe("uavklart");
  });

  it("bekrefter bare et budsjett når hele anslaget er innenfor og komplett", () => {
    // Torsk: 4 porsjoner à 10–20 kr = 40–80 kr. To porsjoner = 20–40 kr.
    const max = (nok: number): Loose => ({ kind: "max_price", nok });
    expect(one(menu("torsk"), max(80)).status).toBe("oppfylt");
    expect(one(menu("torsk"), max(79)).status).toBe("uavklart");
    expect(one(menu("torsk"), max(39)).status).toBe("brutt");
    expect(one([{ recipeId: "torsk", servings: 2 }], max(40)).status).toBe("oppfylt");
    // Karri: minst 60 kr. Kan bryte budsjettet, men aldri bekrefte det.
    expect(one(menu("karri"), max(1000)).status).toBe("uavklart");
    expect(one(menu("karri"), max(59)).status).toBe("brutt");
  });
});

describe("bruk av varer", () => {
  const spinach: Loose = { kind: "use_ingredients", ingredientIds: ["spinat"] };

  it("sier aldri at mengden rekker", () => {
    const result = one(menu("spinatpai"), spinach);
    expect(result.status).toBe("oppfylt");
    expect(result.reason).toContain("Det sier ikke om mengden rekker");
  });

  it("holder fristen for «bruk først»", () => {
    const entries = menu("torsk", "spinatpai");
    expect(one(entries, { ...spinach, by: day(1) }).status).toBe("oppfylt");
    expect(one(entries, { ...spinach, by: day(0) }).status).toBe("brutt");
    expect(one([{ recipeId: "spinatpai" }], { ...spinach, by: day(0) }).status).toBe("uavklart");
    const early: MenuEntry = { date: day(0), title: "Rester" };
    expect(one([early, ...entries], { ...spinach, by: day(0) }).status).toBe("uavklart");
    // Et måltid vi ikke kjenner, men som er etter fristen, kan ikke redde den.
    const late: MenuEntry = { date: day(3), title: "Rester" };
    expect(one([...menu("torsk"), late], { ...spinach, by: day(1) }).status).toBe("brutt");
  });

  it("holder saken åpen når et måltid ikke er en av våre oppskrifter", () => {
    expect(one(menu("torsk"), spinach).status).toBe("brutt");
    expect(one([...menu("torsk"), PIZZA], spinach).status).toBe("uavklart");
  });
});

describe("hele menyen", () => {
  it("lar et brutt ønske stå uten å endre status, og et brutt krav avgjøre", () => {
    const wish: Loose = { kind: "total_time", level: "onske", maxMinutes: 30 };
    const entries = menu("linsegryte");
    expect(run(entries, wish)).toMatchObject({ status: "oppfylt", results: [{ status: "brutt" }] });
    expect(run(entries, wish, { ...wish, level: "krav" }).status).toBe("brutt");
  });

  it("sier fra når samme vare både skal brukes og unngås, og endrer ikke kravene", () => {
    const result = run(
      menu("linsegryte"),
      { kind: "avoid_ingredients", ingredientIds: ["koriander"] },
      { kind: "use_ingredients", ingredientIds: ["koriander"] },
    );
    expect(result.conflicts).toEqual(["Koriander skal både brukes og unngås."]);
    expect(result.results.map(({ status }) => status)).toEqual(["brutt", "oppfylt"]);
  });

  it("melder bare konflikt når varen skal unngås alle dagene den kan brukes", () => {
    const conflicts = (avoid: string[][], use?: string[]) =>
      run(
        menu("linsegryte"),
        ...avoid.map((weekdays): Loose => ({
          kind: "avoid_ingredients",
          ingredientIds: ["koriander"],
          weekdays,
        })),
        {
          kind: "use_ingredients",
          ingredientIds: ["koriander"],
          ...(use ? { weekdays: use } : {}),
        },
      ).conflicts.length;
    expect(conflicts([["tirsdag"]], ["mandag"])).toBe(0);
    expect(conflicts([["tirsdag"]])).toBe(0);
    expect(conflicts([["tirsdag"]], ["mandag", "tirsdag"])).toBe(0);
    expect(conflicts([["mandag"], ["tirsdag"]], ["mandag", "tirsdag"])).toBe(1);
  });

  it("finner gjentakelser og lar ukjente ønsker stå åpne", () => {
    expect(one(menu("torsk", "torsk"), { kind: "no_repeats" })).toMatchObject({
      status: "brutt",
      findings: [{ entry: 1 }],
    });
    expect(one([PIZZA, { title: "fredagspizza" }], { kind: "no_repeats" }).status).toBe("brutt");
    expect(one([PIZZA, { title: "Rester" }], { kind: "no_repeats" }).status).toBe("oppfylt");
    expect(one(menu("torsk"), { kind: "other", text: "Barnet liker det" }).status).toBe("uavklart");
  });

  it("stopper på en ukjent oppskrift i stedet for å hoppe over den", () => {
    expect(() => run(menu("finnes-ikke"))).toThrow("finnes-ikke");
  });

  it("krever enten en oppskrift eller en tittel", () => {
    expect(MenuEntry.safeParse({}).success).toBe(false);
    expect(MenuEntry.safeParse({ recipeId: "a", title: "b" }).success).toBe(false);
  });

  it("bekrefter ikke en tom meny, og avviser et umulig antall", () => {
    expect(run([], { kind: "no_repeats" }).status).toBe("uavklart");
    const range = { kind: "category", level: "krav", category: "middag", min: 3, max: 2 };
    expect(MenuRequirement.safeParse(range).success).toBe(false);
    const fish = { kind: "main_ingredient", level: "krav", ingredientCategory: "fisk_skalldyr" };
    expect(MenuRequirement.safeParse({ ...fish, min: 3, max: 2 }).success).toBe(false);
    expect(MenuRequirement.safeParse({ ...fish, min: 2 }).success).toBe(true);
  });
});
