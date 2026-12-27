import { z } from "zod";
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

export const MenuRequirement = z.discriminatedUnion("kind", [
  requirement("avoid_allergens", { allergens: z.array(Allergen).min(1) }),
  requirement("avoid_ingredients", { ingredientIds: z.array(Id).min(1).max(100) }),
  requirement("avoid_ingredient_categories", { categories: z.array(IngredientCategory).min(1) }),
  requirement("diet", {
    diet: z.enum(["vegansk", "vegetarisk"]),
    min: Count.optional().describe("Minst så mange måltider. Uten: alle."),
  }),
  requirement("category", {
    category: z.enum(ALL_CATEGORY_IDS),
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
export type MenuRequirement = z.infer<typeof MenuRequirement>;

/** Det kontrollen trenger å vite om en oppskrift. */
export interface MenuRecipe {
  id: string;
  title: string;
  /** Alle varene, også fra underoppskrifter. */
  ingredients: readonly { id: string; name: string; category: IngredientCategory }[];
  allergens: RecipeAllergens;
  /** Kostmerket når det er sikkert, ellers null. */
  diet: "vegansk" | "vegetarisk" | null;
  /** Er alle varene kjent? Hvis ikke, kan kostmerket ikke avgjøres. */
  dietKnown: boolean;
  /** Forbeholdet når kostmerket avhenger av hvilken vare som kjøpes. */
  dietCondition: string | null;
  categories?: RecipeCategories | undefined;
  totalTimeMinutes?: number | undefined;
  scores: Partial<Record<MenuScoreDimension, { value: number; preliminary: boolean }>>;
  servings: number;
  /** Pris per porsjon i kroner. `complete: false` betyr at noe mangler pris, så tallet er et minstebeløp. */
  price: { low: number; high: number; complete: boolean } | null;
}

export type MenuStatus = "oppfylt" | "brutt" | "uavklart";

export interface MenuFinding {
  /** Plassen i menyen, fra 0. */
  entry: number;
  status: Exclude<MenuStatus, "oppfylt">;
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
  return found.length === 0
    ? met()
    : broken(`Inneholder ${andList.format(unique(found.map(({ name }) => lower(name))))}.`);
}

function hasDiet(recipe: MenuRecipe, wanted: "vegansk" | "vegetarisk"): Verdict {
  if (recipe.diet === "vegansk" || recipe.diet === wanted) return met();
  if (!recipe.dietKnown) return unclear("Vi kjenner ikke alle varene i retten.");
  // Et forbehold om vegansk sier også at retten kan være vegetarisk; et forbehold om vegetarisk sier ingenting
  // om vegansk.
  const condition = recipe.dietCondition;
  if (condition !== null && (wanted === "vegetarisk" || condition.startsWith("Vegansk"))) {
    return unclear(`${condition}.`);
  }
  return broken(`Er ikke merket ${wanted}.`);
}

function withinActiveTime(recipe: MenuRecipe, maxMinutes: number): Verdict {
  const total = recipe.totalTimeMinutes;
  if (total === undefined) return unclear("Oppskriften oppgir verken aktiv eller samlet tid.");
  // Aktiv tid kan ikke være lengre enn samlet tid. Den andre veien vet vi ingenting.
  return total <= maxMinutes
    ? met()
    : unclear(`Samlet tid er ${total} minutter. Vi vet ikke hvor mye av den som er aktiv.`);
}

function hasScore(recipe: MenuRecipe, dimension: MenuScoreDimension, min: number): Verdict {
  const score = recipe.scores[dimension];
  if (score === undefined) return unclear("Skåren mangler.");
  if (score.preliminary) return unclear("Skåren er foreløpig og bygger på lite data.");
  return score.value >= min ? met() : broken(`Skåren er ca. ${Math.round(score.value)}.`);
}

const inCategory = (recipe: MenuRecipe, category: RecipeCategoryId): Verdict => {
  if (recipe.categories === undefined) return unclear("Retten er ikke kategorisert.");
  const ids: readonly string[] = Object.values(recipe.categories).flat();
  return ids.includes(category) ? met() : broken("Hører ikke til kategorien.");
};

type Outcome = Omit<RequirementResult, "requirement">;

const judge = (slot: Slot, check: (recipe: MenuRecipe) => Verdict): Verdict =>
  slot.recipe === null ? unclear(NO_RECIPE) : check(slot.recipe);

/** Alle måltidene må passere. */
function every(
  slots: readonly Slot[],
  check: (recipe: MenuRecipe) => Verdict,
  ok: string,
): Outcome {
  const findings = slots.flatMap((slot): MenuFinding[] => {
    const { status, reason } = judge(slot, check);
    return status === "oppfylt" ? [] : [{ entry: slot.index, status, reason }];
  });
  const count = (status: MenuStatus) => findings.filter((item) => item.status === status).length;
  if (count("brutt") > 0) {
    return { status: "brutt", reason: `Brutt av ${meals(count("brutt"))}.`, findings };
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
  if ((min !== undefined && possible < min) || (max !== undefined && sure > max)) {
    return { status: "brutt", reason, findings: [] };
  }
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
    return { status: "brutt", reason: "Selv det laveste prisanslaget er over beløpet.", findings };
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

function usesIngredients(
  slots: readonly Slot[],
  ingredientIds: readonly string[],
  by: IsoDate | undefined,
  nameOf: (id: string) => string,
): Outcome {
  const uses = (id: string) =>
    slots.filter(({ recipe }) => recipe?.ingredients.some((ingredient) => ingredient.id === id));
  const names = (ids: readonly string[]) => andList.format(ids.map((id) => lower(nameOf(id))));
  const unused = ingredientIds.filter((id) => uses(id).length === 0);
  if (unused.length > 0) {
    const reason = `Ingen av oppskriftene bruker ${names(unused)}.`;
    return slots.some(({ recipe }) => recipe === null)
      ? {
          status: "uavklart",
          reason: `${reason} Måltidene uten oppskrift hos oss kan ikke kontrolleres.`,
          findings: [],
        }
      : { status: "brutt", reason, findings: [] };
  }
  if (by !== undefined) {
    const late = ingredientIds.filter((id) =>
      uses(id).every(({ entry }) => entry.date !== undefined && entry.date > by),
    );
    if (late.length > 0) {
      return { status: "brutt", reason: `${by} er før ${names(late)} blir brukt.`, findings: [] };
    }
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
  const findings = slots.flatMap(({ index, recipe }): MenuFinding[] => {
    if (recipe === null) return [];
    if (!seen.has(recipe.id)) {
      seen.add(recipe.id);
      return [];
    }
    return [{ entry: index, status: "brutt", reason: `${recipe.title} er med flere ganger.` }];
  });
  return findings.length > 0
    ? { status: "brutt", reason: "Samme oppskrift er med flere ganger.", findings }
    : { status: "oppfylt", reason: "Ingen oppskrift er med to ganger.", findings };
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
        "Ingen av rettene har disse ingrediensene.",
      );
    case "avoid_ingredient_categories":
      return every(
        slots,
        (recipe) =>
          avoidIngredients(recipe, ({ category }) => requirement.categories.includes(category)),
        `Ingen av rettene har ${andList.format(requirement.categories.map((c) => lower(INGREDIENT_CATEGORY_LABELS_NB[c])))}.`,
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
    case "total_time":
      return every(
        slots,
        ({ totalTimeMinutes: total }) => {
          if (total === undefined) return unclear("Oppskriften oppgir ikke samlet tid.");
          return total <= requirement.maxMinutes ? met() : broken(`Tar ${total} minutter.`);
        },
        "Samlet tid er innenfor for alle rettene.",
      );
    case "active_time":
      return every(
        slots,
        (recipe) => withinActiveTime(recipe, requirement.maxMinutes),
        "Hele tiden er innenfor for alle rettene, så den aktive tiden er det også.",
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

/** Varer som både skal brukes og unngås. Et av valgene må endres av brukeren, aldri av oss. */
function findConflicts(
  requirements: readonly MenuRequirement[],
  nameOf: (id: string) => string,
): string[] {
  const avoided = new Set(
    requirements.flatMap((item) => (item.kind === "avoid_ingredients" ? item.ingredientIds : [])),
  );
  const both = requirements.flatMap((item) =>
    item.kind === "use_ingredients" ? item.ingredientIds.filter((id) => avoided.has(id)) : [],
  );
  return unique(both).map((id) => `${nameOf(id)} skal både brukes og unngås.`);
}

/**
 * Kontrollerer menyen mot kravene og ønskene. Kalleren har slått opp alle oppskriftene; en ukjent id er en feil i
 * forslaget og skal meldes før kontrollen, ikke hoppes over.
 */
export function checkMenu(
  entries: readonly MenuEntry[],
  requirements: readonly MenuRequirement[],
  recipesById: ReadonlyMap<string, MenuRecipe>,
  nameOf: (ingredientId: string) => string,
): MenuCheck {
  const slots = entries.map((entry, index): Slot => {
    const recipe = entry.recipeId === undefined ? null : recipesById.get(entry.recipeId);
    if (recipe === undefined) throw new Error(`Ukjent oppskrift i menyen: ${entry.recipeId}`);
    return { index, entry, recipe };
  });
  const results = requirements.map((requirement): RequirementResult => {
    const { weekdays } = requirement;
    if (weekdays === undefined) return { requirement, ...check(requirement, slots, nameOf) };
    const affected = slots.filter(
      ({ entry }) => entry.date !== undefined && weekdays.includes(weekdayOf(entry.date)),
    );
    const outcome = check(requirement, affected, nameOf);
    // Uten dato vet vi ikke om et måltid er omfattet. Bare et måltid som selv bryter kravet, avgjør det likevel.
    const undated = slots.filter(({ entry }) => entry.date === undefined);
    if (undated.length > 0 && !outcome.findings.some(({ status }) => status === "brutt")) {
      const findings = undated.map(({ index }): MenuFinding => ({
        entry: index,
        status: "uavklart",
        reason: "Måltidet mangler dato.",
      }));
      const reason = "Kravet gjelder bestemte dager, men ikke alle måltidene har dato.";
      return { requirement, status: "uavklart", reason, findings };
    }
    if (affected.length === 0) {
      const reason = "Menyen har ingen måltider de dagene.";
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
