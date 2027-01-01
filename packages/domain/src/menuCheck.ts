import { z } from "zod";
import { RecipeDiet, dietSatisfies } from "./animalOrigin";
import { ALLERGEN_LABELS_NB, Allergen } from "./allergen";
import { Id, IsoDate } from "./common";
import { INGREDIENT_CATEGORY_LABELS_NB, IngredientCategory } from "./ingredient";
import { mayContainAnyAllergen, type RecipeAllergens } from "./recipeAllergens";
import {
  RECIPE_CATEGORY_DIMENSIONS,
  recipeCategoryIds,
  type RecipeCategories,
  type RecipeCategoryId,
} from "./recipeCategory";
import {
  recipeMinutes,
  withinMinutes,
  type EstimatedTime,
  type MinuteRange,
  type RecipeMinutes,
} from "./recipeMenuFacts";

/**
 * Kontroll av et menyforslag mot det brukeren har bedt om (#835, planen for måltidsplanlegging, etappe 1).
 * Forslaget lages av brukerens egen KI-agent; her avgjøres det med faste regler hva som er oppfylt, brutt eller
 * ikke kan avgjøres. Ren funksjon: ingenting lagres, og et krav endres eller droppes aldri.
 *
 * `krav` er absolutte, `onske` er relative. De vurderes likt, men telles hver for seg, så et oppfylt ønske aldri
 * kan veie opp for et brutt krav.
 */

export const WEEKDAYS = [
  "mandag",
  "tirsdag",
  "onsdag",
  "torsdag",
  "fredag",
  "lordag",
  "sondag",
] as const;
export const Weekday = z.enum(WEEKDAYS);
export type Weekday = z.infer<typeof Weekday>;

/** Ukedagen for en dato. */
export function weekdayOf(date: IsoDate): Weekday {
  return WEEKDAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7]!;
}

export const MenuEntry = z
  .object({
    date: IsoDate.optional().describe(
      "Dato (ÅÅÅÅ-MM-DD). Trengs for krav som gjelder bestemte dager.",
    ),
    meal: z.enum(recipeCategoryIds("meals")).optional(),
    recipeId: Id.optional().describe("Oppskriftens id fra search_recipes."),
    title: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe("Bare for måltid uten oppskrift hos oss, som en fast pizza eller «spiser ute»."),
    servings: z
      .number()
      .positive()
      .max(100)
      .optional()
      .describe("Porsjoner som lages. Uten tall brukes oppskriftens eget antall."),
  })
  .strict()
  .refine((entry) => (entry.recipeId === undefined) !== (entry.title === undefined), {
    message: "Oppgi enten recipeId eller title.",
  });
export type MenuEntry = z.infer<typeof MenuEntry>;

export const MENU_SCORE_DIMENSIONS = ["health", "environment", "welfare", "ethics"] as const;
export type MenuScoreDimension = (typeof MENU_SCORE_DIMENSIONS)[number];

const ALL_CATEGORY_IDS = RECIPE_CATEGORY_DIMENSIONS.flatMap(({ key }) => [
  ...recipeCategoryIds(key),
]) as [RecipeCategoryId, ...RecipeCategoryId[]];

const requirement = <K extends string, T extends z.ZodRawShape>(kind: K, shape: T) =>
  z
    .object({
      kind: z.literal(kind),
      level: z.enum(["krav", "onske"]).describe("krav = absolutt, onske = gjerne."),
      label: z.string().trim().max(200).optional().describe("Brukerens egne ord."),
      weekdays: z
        .array(Weekday)
        .min(1)
        .optional()
        .describe("Gjelder bare måltidene disse dagene. Uten: hele menyen."),
      ...shape,
    })
    .strict();

const Minutes = z.number().int().positive().max(1440);
const Count = z.number().int().min(0).max(100);

/** Kravtypene hver for seg, for den som skal beskrive dem i et skjema. Innhold valideres med `MenuRequirement`. */
export const MenuRequirementKinds = z.discriminatedUnion("kind", [
  requirement("avoid_allergens", { allergens: z.array(Allergen).min(1) }),
  requirement("avoid_ingredients", { ingredientIds: z.array(Id).min(1).max(100) }),
  requirement("avoid_ingredient_categories", { categories: z.array(IngredientCategory).min(1) }),
  requirement("diet", {
    diet: RecipeDiet,
    min: Count.optional().describe("Minst så mange måltider. Uten: alle."),
  }),
  requirement("category", {
    category: z.enum(ALL_CATEGORY_IDS),
    min: Count.optional(),
    max: Count.optional(),
  }),
  requirement("main_ingredient", {
    ingredientCategory: IngredientCategory.describe("Varegruppen retten er bygget rundt."),
    min: Count.optional(),
    max: Count.optional(),
  }),
  requirement("total_time", { maxMinutes: Minutes }),
  requirement("active_time", { maxMinutes: Minutes }),
  requirement("min_score", {
    dimension: z.enum(MENU_SCORE_DIMENSIONS),
    value: z.number().min(0).max(100),
  }),
  requirement("max_price", { nok: z.number().positive() }),
  requirement("use_ingredients", {
    ingredientIds: z.array(Id).min(1).max(100),
    by: IsoDate.optional().describe("Varene skal brukes senest denne datoen, for «bruk … først»."),
  }),
  requirement("no_repeats", {}),
  requirement("other", {
    text: z.string().trim().min(1).max(300).describe("Et ønske ingen av de andre typene dekker."),
  }),
]);
export const MenuRequirement = MenuRequirementKinds.refine(
  (item) =>
    (item.kind !== "category" && item.kind !== "main_ingredient") ||
    (item.min ?? 0) <= (item.max ?? Infinity),
  { message: "min kan ikke være større enn max.", path: ["min"] },
);
export type MenuRequirement = z.infer<typeof MenuRequirement>;

/** Det kontrollen trenger å vite om en oppskrift. */
export interface MenuRecipe {
  id: string;
  title: string;
  /** Alle varene, også fra underoppskrifter. */
  ingredients: readonly { id: string; name: string; category: IngredientCategory }[];
  allergens: RecipeAllergens;
  /** Kostmerket når det er sikkert, ellers null. */
  diet: RecipeDiet | null;
  /** Er alle varene kjent? Hvis ikke, kan vi ikke bekrefte at noe mangler i retten. */
  ingredientsKnown: boolean;
  /** Forbeholdet når kostmerket avhenger av hvilken vare som kjøpes. */
  dietCondition: string | null;
  categories?: RecipeCategories | undefined;
  /** Det retten er bygget rundt. Utelatt når det ikke er vurdert. */
  mainIngredientIds?: readonly string[] | undefined;
  totalTimeMinutes?: number | undefined;
  /** Det kontrollerte anslaget på tid. Går foran kildens tid. */
  time?: EstimatedTime | null | undefined;
  scores: Partial<Record<MenuScoreDimension, { value: number; preliminary: boolean }>>;
  servings: number;
  /** Pris per porsjon i kroner. `complete: false` betyr at noe mangler pris, så tallet er et minstebeløp. */
  price: { low: number; high: number; complete: boolean } | null;
}

export type MenuStatus = "oppfylt" | "brutt" | "uavklart";

/** Et måltid kravet ikke er oppfylt for, eller som oppfyller det med et forbehold. */
export interface MenuFinding {
  /** Plassen i menyen, fra 0. */
  entry: number;
  status: MenuStatus;
  reason: string;
}

export interface RequirementResult {
  requirement: MenuRequirement;
  status: MenuStatus;
  reason: string;
  /** Måltidene som gjør at kravet er brutt eller uavklart. */
  findings: MenuFinding[];
}

export interface MenuCheck {
  /** `brutt` når minst ett krav er brutt, `uavklart` når minst ett krav ikke kan avgjøres. Ønsker teller ikke. */
  status: MenuStatus;
  results: RequirementResult[];
  /** Krav og ønsker som ikke kan oppfylles samtidig. */
  conflicts: string[];
}

interface Slot {
  index: number;
  entry: MenuEntry;
  /** Null når måltidet ikke er en av våre oppskrifter. */
  recipe: MenuRecipe | null;
}

type Verdict = { status: MenuStatus; reason: string };
const met = (reason = ""): Verdict => ({ status: "oppfylt", reason });
const broken = (reason: string): Verdict => ({ status: "brutt", reason });
const unclear = (reason: string): Verdict => ({ status: "uavklart", reason });

const andList = new Intl.ListFormat("nb", { type: "conjunction" });
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const meals = (count: number) => plural(count, "måltid", "måltider");
const lower = (text: string) => text.toLocaleLowerCase("nb");
const unique = <T>(items: readonly T[]): T[] => [...new Set(items)];

const UNKNOWN_CONTENT = "Vi kjenner ikke alle varene i retten.";
/** Majones har egg, men er registrert som saus. Det må sies når en vare ikke er funnet. */
const COMPOSITE_CAVEAT = "Hva sammensatte varer som sauser og brød er laget av, er ikke vurdert.";
const NO_RECIPE = "Måltidet er ikke en av våre oppskrifter, så det kan ikke kontrolleres.";

function avoidAllergens(recipe: MenuRecipe, avoided: readonly Allergen[]): Verdict {
  const certain = recipe.allergens.certain.filter((allergen) => avoided.includes(allergen));
  if (certain.length > 0) {
    return broken(
      `Inneholder ${andList.format(certain.map((a) => lower(ALLERGEN_LABELS_NB[a])))}.`,
    );
  }
  if (!mayContainAnyAllergen(recipe.allergens, avoided)) return met();
  const varying = recipe.allergens.varying.filter((item) =>
    item.allergens.some((allergen) => avoided.includes(allergen)),
  );
  const unknown = recipe.allergens.unknown;
  return unclear(
    [
      ...varying.map((item) => item.text),
      ...(unknown.length > 0
        ? [`Vi vet ikke hvilke allergener ${andList.format(unknown)} inneholder. Sjekk pakken.`]
        : []),
    ].join(" "),
  );
}

function avoidIngredients(
  recipe: MenuRecipe,
  isAvoided: (ingredient: MenuRecipe["ingredients"][number]) => boolean,
): Verdict {
  const found = recipe.ingredients.filter(isAvoided);
  if (found.length > 0) {
    return broken(`Inneholder ${andList.format(unique(found.map(({ name }) => lower(name))))}.`);
  }
  return recipe.ingredientsKnown ? met() : unclear(UNKNOWN_CONTENT);
}

function hasDiet(recipe: MenuRecipe, wanted: RecipeDiet): Verdict {
  if (dietSatisfies(recipe.diet, wanted)) return met();
  if (!recipe.ingredientsKnown) return unclear(UNKNOWN_CONTENT);
  // Et forbehold om vegansk sier også at retten kan være vegetarisk; et forbehold om vegetarisk sier ingenting
  // om vegansk.
  const condition = recipe.dietCondition;
  if (condition !== null && (wanted === "vegetarisk" || condition.startsWith("Vegansk"))) {
    return unclear(`${condition}.`);
  }
  return broken(`Er ikke merket ${wanted}.`);
}

/** «25–35 minutter (anslått)» */
const minutesText = ({ low, high }: MinuteRange, estimated: boolean): string =>
  `${low === high ? high : `${low}–${high}`} minutter${estimated ? " (anslått)" : ""}`;

/** Bløtlegging og lignende regnes ikke med i tiden, men må sies, så ingen oppdager det samme dag. */
function advanceText({ advance }: RecipeMinutes): string {
  if (advance === 0) return "";
  const time =
    advance < 90
      ? `${advance} minutter`
      : `${String(Math.round(advance / 30) / 2).replace(".", ",")} timer`;
  return `Må forberedes ${time} i forveien (anslått). Det er ikke regnet med i tiden.`;
}

function withinTotalTime(recipe: MenuRecipe, maxMinutes: number): Verdict {
  const minutes = recipeMinutes(recipe);
  if (!minutes) return unclear("Samlet tid er ikke kjent.");
  const advance = advanceText(minutes);
  const text = `Tar ${minutesText(minutes.total, minutes.estimated)}. ${advance}`.trim();
  const within = withinMinutes(minutes.total, maxMinutes);
  return within === "ja" ? met(advance) : within === "nei" ? broken(text) : unclear(text);
}

function withinActiveTime(recipe: MenuRecipe, maxMinutes: number): Verdict {
  const minutes = recipeMinutes(recipe);
  if (!minutes) return unclear("Verken aktiv eller samlet tid er kjent.");
  const { active, total, estimated } = minutes;
  // Aktiv tid kan ikke være lengre enn samlet tid. Den andre veien vet vi ingenting.
  const advance = advanceText(minutes);
  if (withinMinutes(active ?? total, maxMinutes) === "ja") return met(advance);
  if (!active) {
    return unclear(
      `Samlet tid er ${total.high} minutter. Vi vet ikke hvor mye av den som er aktiv.`,
    );
  }
  const text = `Aktiv tid er ${minutesText(active, estimated)}. ${advance}`.trim();
  return withinMinutes(active, maxMinutes) === "nei" ? broken(text) : unclear(text);
}

function hasScore(recipe: MenuRecipe, dimension: MenuScoreDimension, min: number): Verdict {
  const score = recipe.scores[dimension];
  if (score === undefined) return unclear("Skåren mangler.");
  if (score.preliminary) return unclear("Skåren er foreløpig og bygger på lite data.");
  // Sammenlignes slik den vises, så «ca. 70» aldri er under 70.
  const shown = Math.round(score.value);
  return shown >= min ? met() : broken(`Skåren er ca. ${shown}.`);
}

const inCategory = (recipe: MenuRecipe, category: RecipeCategoryId): Verdict => {
  if (recipe.categories === undefined) return unclear("Retten er ikke kategorisert.");
  const ids: readonly string[] = Object.values(recipe.categories).flat();
  return ids.includes(category) ? met() : broken("Hører ikke til kategorien.");
};

/** Er retten bygget rundt en vare i gruppen? Litt ansjos i en saus gjør den ikke til en fiskerett. */
function builtAround(recipe: MenuRecipe, category: IngredientCategory): Verdict {
  const members = recipe.ingredients.filter((ingredient) => ingredient.category === category);
  if (members.length === 0 && recipe.ingredientsKnown) {
    return broken(`Har ingen varer i gruppen «${INGREDIENT_CATEGORY_LABELS_NB[category]}».`);
  }
  const main = recipe.mainIngredientIds;
  if (main === undefined) return unclear("Hovedråvaren er ikke vurdert.");
  return members.some(({ id }) => main.includes(id))
    ? met()
    : broken(`Hovedråvaren er ikke i gruppen «${INGREDIENT_CATEGORY_LABELS_NB[category]}».`);
}

interface Outcome extends Omit<RequirementResult, "requirement"> {
  /** Kravet er brutt uansett hvilke måltider som kommer i tillegg. */
  lasting?: true;
}

const judge = (slot: Slot, check: (recipe: MenuRecipe) => Verdict): Verdict =>
  slot.recipe === null ? unclear(NO_RECIPE) : check(slot.recipe);

/** Alle måltidene må passere. Et måltid som passerer med et forbehold, er også med i funnene. */
function every(
  slots: readonly Slot[],
  check: (recipe: MenuRecipe) => Verdict,
  ok: string,
): Outcome {
  const findings = slots.flatMap((slot): MenuFinding[] => {
    const { status, reason } = judge(slot, check);
    return status === "oppfylt" && !reason ? [] : [{ entry: slot.index, status, reason }];
  });
  const count = (status: MenuStatus) => findings.filter((item) => item.status === status).length;
  if (count("brutt") > 0) {
    const reason = `Brutt av ${meals(count("brutt"))}.`;
    return { status: "brutt", reason, findings, lasting: true };
  }
  if (count("uavklart") > 0) {
    const reason = `Kan ikke avgjøres for ${meals(count("uavklart"))}.`;
    return { status: "uavklart", reason, findings };
  }
  return { status: "oppfylt", reason: ok, findings };
}

/** Et antall måltider må passere. Et måltid vi ikke kan avgjøre, kan telle med, men bekrefter aldri antallet. */
function counted(
  slots: readonly Slot[],
  check: (recipe: MenuRecipe) => Verdict,
  { min, max }: { min?: number | undefined; max?: number | undefined },
): Outcome {
  const verdicts = slots.map((slot) => ({ slot, ...judge(slot, check) }));
  const sure = verdicts.filter(({ status }) => status === "oppfylt").length;
  const open = verdicts.filter(({ status }) => status === "uavklart");
  const wanted = [
    ...(min !== undefined ? [`minst ${min}`] : []),
    ...(max !== undefined ? [`høyst ${max}`] : []),
  ].join(" og ");
  const reason = `${meals(sure)} passer${open.length > 0 ? `, og ${meals(open.length)} kan ikke avgjøres` : ""}. Ønsket er ${wanted}.`;
  const possible = sure + open.length;
  if (max !== undefined && sure > max) {
    return { status: "brutt", reason, findings: [], lasting: true };
  }
  if (min !== undefined && possible < min) return { status: "brutt", reason, findings: [] };
  if ((min !== undefined && sure < min) || (max !== undefined && possible > max)) {
    const findings = open.map(({ slot, reason }): MenuFinding => ({
      entry: slot.index,
      status: "uavklart",
      reason,
    }));
    return { status: "uavklart", reason, findings };
  }
  return { status: "oppfylt", reason, findings: [] };
}

export interface MenuPrice {
  low: number;
  high: number;
  /** Uten: beløpet er et minstebeløp, fordi noe i menyen mangler pris. */
  complete: boolean;
}

/** Verdien av maten i menyen (det som går med, ikke hele pakker). */
export function menuPrice(slots: readonly Pick<Slot, "entry" | "recipe">[]): MenuPrice {
  const total: MenuPrice = { low: 0, high: 0, complete: true };
  for (const { entry, recipe } of slots) {
    if (!recipe?.price) {
      total.complete = false;
      continue;
    }
    const servings = entry.servings ?? recipe.servings;
    total.low += recipe.price.low * servings;
    total.high += recipe.price.high * servings;
    total.complete &&= recipe.price.complete;
  }
  return total;
}

function withinPrice(slots: readonly Slot[], nok: number): Outcome {
  const { low, high, complete } = menuPrice(slots);
  const findings: MenuFinding[] = [];
  if (low > nok) {
    const reason = "Selv det laveste prisanslaget er over beløpet.";
    return { status: "brutt", reason, findings, lasting: true };
  }
  if (!complete) {
    const reason = "Noe i menyen mangler pris, så anslaget er et minstebeløp.";
    return { status: "uavklart", reason, findings };
  }
  return high <= nok
    ? {
        status: "oppfylt",
        reason:
          "Hele prisanslaget er innenfor beløpet. Det gjelder maten som går med, ikke hele pakker.",
        findings,
      }
    : { status: "uavklart", reason: "Beløpet ligger inne i det usikre prisanslaget.", findings };
}

const UNCHECKED_MEALS = "Måltidene uten oppskrift hos oss kan ikke kontrolleres.";

function usesIngredients(
  slots: readonly Slot[],
  ingredientIds: readonly string[],
  by: IsoDate | undefined,
  nameOf: (id: string) => string,
): Outcome {
  const uses = (id: string) =>
    slots.filter(({ recipe }) => recipe?.ingredients.some((ingredient) => ingredient.id === id));
  const names = (ids: readonly string[]) => andList.format(ids.map((id) => lower(nameOf(id))));
  /** Kan et måltid uten oppskrift bruke varen i tide? Et som er for sent, hjelper ikke. */
  const notUsed = (reason: string): Outcome =>
    slots.some(
      ({ entry, recipe }) =>
        recipe === null && (by === undefined || entry.date === undefined || entry.date <= by),
    )
      ? { status: "uavklart", reason: `${reason} ${UNCHECKED_MEALS}`, findings: [] }
      : { status: "brutt", reason, findings: [] };
  const unused = ingredientIds.filter((id) => uses(id).length === 0);
  if (unused.length > 0) return notUsed(`Ingen av oppskriftene bruker ${names(unused)}.`);
  if (by !== undefined) {
    const late = ingredientIds.filter((id) =>
      uses(id).every(({ entry }) => entry.date !== undefined && entry.date > by),
    );
    if (late.length > 0) return notUsed(`${by} er før ${names(late)} blir brukt.`);
    const undated = ingredientIds.filter(
      (id) => !uses(id).some(({ entry }) => entry.date !== undefined && entry.date <= by),
    );
    if (undated.length > 0) {
      const reason = `Måltidene med ${names(undated)} mangler dato.`;
      return { status: "uavklart", reason, findings: [] };
    }
  }
  return {
    status: "oppfylt",
    reason: `Menyen bruker ${names(ingredientIds)}. Det sier ikke om mengden rekker.`,
    findings: [],
  };
}

function noRepeats(slots: readonly Slot[]): Outcome {
  const seen = new Set<string>();
  const findings = slots.flatMap(({ index, entry, recipe }): MenuFinding[] => {
    const title = recipe?.title ?? entry.title ?? "";
    const key = recipe === null ? `tittel:${lower(title)}` : `oppskrift:${recipe.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      return [];
    }
    return [{ entry: index, status: "brutt", reason: `${title} er med flere ganger.` }];
  });
  return findings.length > 0
    ? { status: "brutt", reason: "Samme rett er med flere ganger.", findings, lasting: true }
    : { status: "oppfylt", reason: "Ingen rett er med to ganger.", findings };
}

function check(
  requirement: MenuRequirement,
  slots: readonly Slot[],
  nameOf: (id: string) => string,
): Outcome {
  switch (requirement.kind) {
    case "avoid_allergens":
      return every(
        slots,
        (recipe) => avoidAllergens(recipe, requirement.allergens),
        "Ingen av ingrediensene er registrert med disse allergenene. Spor av allergener er ikke vurdert, så sjekk pakkene.",
      );
    case "avoid_ingredients":
      return every(
        slots,
        (recipe) => avoidIngredients(recipe, ({ id }) => requirement.ingredientIds.includes(id)),
        `Ingen av varene i oppskriftene er registrert som ${andList.format(requirement.ingredientIds.map((id) => lower(nameOf(id))))}. ${COMPOSITE_CAVEAT}`,
      );
    case "avoid_ingredient_categories":
      return every(
        slots,
        (recipe) =>
          avoidIngredients(recipe, ({ category }) => requirement.categories.includes(category)),
        `Ingen av varene i oppskriftene er registrert i gruppen ${andList.format(requirement.categories.map((c) => `«${INGREDIENT_CATEGORY_LABELS_NB[c]}»`))}. ${COMPOSITE_CAVEAT}`,
      );
    case "diet":
      return requirement.min === undefined
        ? every(slots, (recipe) => hasDiet(recipe, requirement.diet), `Alt er ${requirement.diet}.`)
        : counted(slots, (recipe) => hasDiet(recipe, requirement.diet), requirement);
    case "category":
      return requirement.min === undefined && requirement.max === undefined
        ? every(
            slots,
            (recipe) => inCategory(recipe, requirement.category),
            "Alle rettene hører til kategorien.",
          )
        : counted(slots, (recipe) => inCategory(recipe, requirement.category), requirement);
    case "main_ingredient": {
      const { ingredientCategory, min, max } = requirement;
      const passes = (recipe: MenuRecipe) => builtAround(recipe, ingredientCategory);
      return min === undefined && max === undefined
        ? every(slots, passes, "Hovedråvaren er i varegruppen i alle rettene.")
        : counted(slots, passes, requirement);
    }
    case "total_time":
      return every(
        slots,
        (recipe) => withinTotalTime(recipe, requirement.maxMinutes),
        "Samlet tid er innenfor for alle rettene.",
      );
    case "active_time":
      return every(
        slots,
        (recipe) => withinActiveTime(recipe, requirement.maxMinutes),
        "Den aktive tiden er innenfor for alle rettene.",
      );
    case "min_score":
      return every(
        slots,
        (recipe) => hasScore(recipe, requirement.dimension, requirement.value),
        "Alle rettene er over grensen.",
      );
    case "max_price":
      return withinPrice(slots, requirement.nok);
    case "use_ingredients":
      return usesIngredients(slots, requirement.ingredientIds, requirement.by, nameOf);
    case "no_repeats":
      return noRepeats(slots);
    case "other":
      return {
        status: "uavklart",
        reason: "Etisk mat har ingen data som kan kontrollere dette.",
        findings: [],
      };
  }
}

/**
 * Varer som skal unngås alle dagene de kan brukes. Et av valgene må endres av brukeren, aldri av oss.
 */
function findConflicts(
  requirements: readonly MenuRequirement[],
  nameOf: (id: string) => string,
): string[] {
  const avoidedDays = (id: string) =>
    new Set(
      requirements.flatMap((item) =>
        item.kind === "avoid_ingredients" && item.ingredientIds.includes(id)
          ? (item.weekdays ?? WEEKDAYS)
          : [],
      ),
    );
  const both = requirements.flatMap((item) =>
    item.kind === "use_ingredients"
      ? item.ingredientIds.filter((id) => {
          const avoided = avoidedDays(id);
          return (item.weekdays ?? WEEKDAYS).every((day) => avoided.has(day));
        })
      : [],
  );
  return unique(both).map((id) => `${nameOf(id)} skal både brukes og unngås.`);
}

/** Id-er i forslaget som ikke finnes. Å hoppe over dem ville gitt en falsk bekreftelse. */
export class UnknownMenuReferenceError extends Error {
  constructor(
    readonly recipeIds: readonly string[],
    readonly ingredientIds: readonly string[],
  ) {
    super(
      [
        ...(recipeIds.length > 0 ? [`Ukjente oppskrifter: ${recipeIds.join(", ")}.`] : []),
        ...(ingredientIds.length > 0 ? [`Ukjente ingredienser: ${ingredientIds.join(", ")}.`] : []),
      ].join(" "),
    );
    this.name = "UnknownMenuReferenceError";
  }
}

/**
 * Kontrollerer menyen mot kravene og ønskene. Kalleren slår opp oppskriftene, også med tilbehøret til måltidet, og
 * kjenner navnet på alle ingrediensene. En ukjent id gir `UnknownMenuReferenceError`.
 */
export function checkMenu(
  entries: readonly MenuEntry[],
  requirements: readonly MenuRequirement[],
  recipeOf: (entry: MenuEntry) => MenuRecipe | undefined,
  ingredientName: (ingredientId: string) => string | undefined,
): MenuCheck {
  const recipes = entries.map(recipeOf);
  const unknownRecipes = entries.flatMap(({ recipeId }, index) =>
    recipeId === undefined || recipes[index] ? [] : [recipeId],
  );
  const unknownIngredients = requirements.flatMap((item) =>
    "ingredientIds" in item
      ? item.ingredientIds.filter((id) => ingredientName(id) === undefined)
      : [],
  );
  if (unknownRecipes.length + unknownIngredients.length > 0) {
    throw new UnknownMenuReferenceError(unique(unknownRecipes), unique(unknownIngredients));
  }
  const nameOf = (id: string) => ingredientName(id) ?? id;
  const slots = entries.map((entry, index): Slot => ({
    index,
    entry,
    recipe: recipes[index] ?? null,
  }));
  const results = requirements.map((requirement): RequirementResult => {
    const { weekdays } = requirement;
    const affected = slots.filter(
      ({ entry }) =>
        weekdays === undefined ||
        (entry.date !== undefined && weekdays.includes(weekdayOf(entry.date))),
    );
    const { lasting, ...outcome } = check(requirement, affected, nameOf);
    // Uten dato vet vi ikke om et måltid er omfattet. Bare et brudd som flere måltider ikke kan rette opp, står.
    const undated =
      weekdays === undefined ? [] : slots.filter(({ entry }) => entry.date === undefined);
    if (undated.length > 0 && !lasting) {
      const findings = undated.map(({ index }): MenuFinding => ({
        entry: index,
        status: "uavklart",
        reason: "Måltidet mangler dato.",
      }));
      const reason = "Kravet gjelder bestemte dager, men ikke alle måltidene har dato.";
      return { requirement, status: "uavklart", reason, findings };
    }
    if (affected.length === 0) {
      const reason = "Menyen har ingen måltider dette gjelder.";
      return { requirement, status: "uavklart", reason, findings: [] };
    }
    return { requirement, ...outcome };
  });
  const required = results.filter(({ requirement }) => requirement.level === "krav");
  const has = (status: MenuStatus) => required.some((result) => result.status === status);
  return {
    status: has("brutt") ? "brutt" : has("uavklart") ? "uavklart" : "oppfylt",
    results,
    conflicts: findConflicts(requirements, nameOf),
  };
}
