import { z } from "zod";

/**
 * Kategoriene en oppskrift kan ha, i tre uavhengige dimensjoner (#825, ADR 20261226-j4cn). Dette er den ENE
 * kilden for id, norsk navn, rekkefølge og faglig kriterium: skjemaet, filteret, visningen og importprompten
 * bygges av den. En ny kategori er én ny linje her. En id endres aldri etter at den er tatt i bruk; navnet kan.
 *
 * `criterion` sier når kategorien passer, og eies av Etisk mat Kunnskap (utdypes i
 * `docs/product/oppskriftskategorier.md`). `tags` er frie emneknagger som sier det samme som kategorien. De
 * fjernes fra `Recipe.tags`, så samme egenskap aldri vedlikeholdes to steder.
 */
interface CategoryDefinition {
  readonly id: string;
  readonly label: string;
  readonly criterion: string;
  readonly tags?: readonly string[];
}

export const RECIPE_CATEGORY_DIMENSIONS = [
  {
    key: "meals",
    label: "Måltid",
    description: "Måltidene retten naturlig hører til. Tom når den ikke er knyttet til et måltid.",
    categories: [
      {
        id: "frokost",
        label: "Frokost",
        criterion:
          "Spises vanligvis til frokost, som grøt, egg og pannekaker. Middagsrester teller ikke.",
      },
      {
        id: "lunsj",
        label: "Lunsj",
        criterion:
          "Spises vanligvis til lunsj, som suppe, salat og eggeretter, eller hører til slik mat.",
      },
      {
        id: "middag",
        label: "Middag",
        criterion: "Spises vanligvis til middag, eller er tilbehør til middagsmat.",
      },
      {
        id: "kveldsmat",
        label: "Kveldsmat",
        criterion: "Enkel mat som vanligvis spises sent på kvelden, som grøt og eggeretter.",
      },
      {
        id: "mellommaltid",
        label: "Mellommåltid",
        criterion:
          "Spises vanligvis mellom måltidene, som kaffebakst. Ikke bare fordi porsjonen er liten.",
      },
    ],
  },
  {
    key: "servingRoles",
    label: "Serveringsrolle",
    description: "Rollen retten har i måltidet. Minst én.",
    categories: [
      {
        id: "forrett",
        label: "Forrett",
        criterion:
          "Serveres naturlig før en hovedrett. En mindre porsjon av en hovedrett teller ikke.",
      },
      {
        id: "hovedrett",
        label: "Hovedrett",
        criterion:
          "Porsjonen kan være den sentrale delen av et måltid, også til frokost eller lunsj.",
      },
      {
        id: "smarett",
        label: "Smårett",
        criterion: "Mindre rett som vanligvis serveres alene eller sammen med andre småretter.",
      },
      {
        id: "tilbehor",
        label: "Tilbehør",
        criterion: "Serveres vanligvis sammen med en annen rett, som sideretter, sauser og dipper.",
      },
      {
        id: "dessert",
        label: "Dessert",
        criterion: "Serveres naturlig som avslutning på et måltid. Kaffebakst teller ikke.",
      },
      {
        id: "snacks",
        label: "Snacks",
        criterion: "Typisk småspising, også dipp som vanligvis spises med chips.",
      },
      {
        id: "drikke",
        label: "Drikke",
        criterion: "Sluttproduktet er først og fremst en drikk.",
        tags: ["drikk"],
      },
    ],
  },
  {
    key: "dishTypes",
    label: "Rettstype",
    description: "Hva slags rett det er. Tom når ingen av typene passer.",
    categories: [
      {
        id: "suppe",
        label: "Suppe",
        criterion: "Flytende rett som spises med skje, varm eller kald.",
        tags: ["supper"],
      },
      {
        id: "gryterett",
        label: "Gryterett",
        criterion:
          "Småkokt i gryte til en tykk rett. Ikke suppe, og ikke bare fordi en gryte brukes.",
        tags: ["gryte"],
      },
      {
        id: "salat",
        label: "Salat",
        criterion:
          "Blandet, som regel kald rett av grønnsaker, frukt, korn eller belgvekster, med eller uten dressing.",
        tags: ["salater"],
      },
      {
        id: "pastarett",
        label: "Pastarett",
        criterion: "Pasta er en bærende del av retten, også i lasagne.",
        tags: ["pasta"],
      },
      {
        id: "risrett",
        label: "Risrett",
        criterion: "Ris er en bærende del av retten, ikke bare tilbehør.",
      },
      {
        id: "ovnsrett",
        label: "Ovnsrett",
        criterion:
          "Ovnen kjennetegner retten, som i lasagne og ovnsbakte grønnsaker. Gjelder ikke brød og kaker.",
      },
      { id: "grot", label: "Grøt", criterion: "Korn eller gryn kokt til grøt." },
      {
        id: "brod",
        label: "Brød og rundstykker",
        criterion: "Matbrød, rundstykker og flatbrød som bakes i oppskriften.",
        tags: ["brød", "rundstykker"],
      },
      {
        id: "annen_bakst",
        label: "Annen bakst",
        criterion: "Bakst som verken er matbrød eller kake, som boller og scones.",
      },
      {
        id: "pannekaker_vafler",
        label: "Pannekaker og vafler",
        criterion: "Røre av mel, egg og væske stekt i panne eller vaffeljern.",
        tags: ["pannekaker", "vafler"],
      },
      {
        id: "palegg",
        label: "Pålegg",
        criterion: "Laget for å ha på brød. Mat som bare kan ligge på en brødskive, teller ikke.",
      },
      {
        id: "saus_dressing",
        label: "Saus og dressing",
        criterion: "Helles, skjes eller blandes i annen mat, også salsa.",
        tags: ["saus", "dressing"],
      },
      {
        id: "dipp_rore",
        label: "Dipp og røre",
        criterion: "Tykk nok til å dyppe i eller ha ved siden av.",
        tags: ["dipp", "dip", "røre"],
      },
      {
        id: "kake",
        label: "Kake",
        criterion: "Søt kake, også når den heter brød, som bananbrød.",
        tags: ["kaker"],
      },
      {
        id: "smoothie",
        label: "Smoothie",
        criterion: "Frukt, bær eller grønnsaker kjørt til en tykk drikk.",
      },
    ],
  },
] as const satisfies readonly {
  key: string;
  label: string;
  description: string;
  categories: readonly CategoryDefinition[];
}[];

type Dimension = (typeof RECIPE_CATEGORY_DIMENSIONS)[number];
export type RecipeCategoryKey = Dimension["key"];
type CategoryIdOf<K extends RecipeCategoryKey> = Extract<
  Dimension,
  { key: K }
>["categories"][number]["id"];
export type RecipeCategoryId = CategoryIdOf<RecipeCategoryKey>;

function definitionsOf(key: RecipeCategoryKey): readonly CategoryDefinition[] {
  return RECIPE_CATEGORY_DIMENSIONS.find((dimension) => dimension.key === key)!.categories;
}

/** Id-ene i én dimensjon, i visningsrekkefølge. */
export function recipeCategoryIds<K extends RecipeCategoryKey>(
  key: K,
): [CategoryIdOf<K>, ...CategoryIdOf<K>[]] {
  return definitionsOf(key).map(({ id }) => id) as [CategoryIdOf<K>, ...CategoryIdOf<K>[]];
}

/** Gyldige id-er uten gjentakelser. Tom liste betyr at ingen kategori i dimensjonen passer. */
function categoryList<K extends RecipeCategoryKey>(key: K) {
  return z
    .array(z.enum(recipeCategoryIds(key)))
    .superRefine((ids, ctx) => {
      ids.forEach((id, index) => {
        if (ids.indexOf(id) === index) return;
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index],
          message: `«${id}» står flere ganger i "${key}".`,
        });
      });
    })
    .default([]);
}

/** Kategoriene på én oppskrift. Ukjente felt avvises, så en feilskrevet dimensjon ikke forsvinner stille. */
export const RecipeCategories = z
  .object({
    meals: categoryList("meals"),
    servingRoles: categoryList("servingRoles"),
    dishTypes: categoryList("dishTypes"),
  })
  .strict();
export type RecipeCategories = z.infer<typeof RecipeCategories>;

export const NO_RECIPE_CATEGORIES: RecipeCategories = {
  meals: [],
  servingRoles: [],
  dishTypes: [],
};

/** Publiserte oppskrifter må ha minst én serveringsrolle. Måltid og rettstype kan stå tomme. */
export function hasServingRole(recipe: { categories?: RecipeCategories | undefined }): boolean {
  return (recipe.categories?.servingRoles.length ?? 0) > 0;
}

export interface RecipeCategoryGroup {
  key: RecipeCategoryKey;
  label: string;
  categories: { id: RecipeCategoryId; label: string }[];
}

/** Kategoriene med norske navn, i fast rekkefølge. Dimensjoner uten verdi er utelatt. */
export function recipeCategoryGroups(
  categories: RecipeCategories | undefined,
): RecipeCategoryGroup[] {
  if (categories === undefined) return [];
  return RECIPE_CATEGORY_DIMENSIONS.flatMap(({ key, label, categories: all }) => {
    const chosen: readonly string[] = categories[key];
    const named = all
      .filter(({ id }) => chosen.includes(id))
      .map(({ id, label }) => ({ id, label }));
    return named.length > 0 ? [{ key, label, categories: named }] : [];
  });
}

const tagKey = (tag: string): string => tag.trim().toLowerCase().normalize("NFC");

const CATEGORY_TAGS: ReadonlySet<string> = new Set(
  RECIPE_CATEGORY_DIMENSIONS.flatMap(({ categories }) =>
    (categories as readonly CategoryDefinition[]).flatMap(({ id, label, tags }) =>
      [id, label, ...(tags ?? [])].map(tagKey),
    ),
  ),
);

/** De frie emneknaggene, uten dem som sier det samme som en kategori. */
export function withoutCategoryTags(tags: readonly string[]): string[] {
  return tags.filter((tag) => !CATEGORY_TAGS.has(tagKey(tag)));
}

/**
 * Lagrede kategorivalg i filteret som fortsatt finnes. Før #825 lå «suppe» og «gryterett» sammen med
 * måltidene, så en id som hører til en annen dimensjon, flyttes dit. Ukjente id-er faller bort.
 */
export function savedCategoryChoices(
  saved: Partial<Record<RecipeCategoryKey, unknown>>,
): RecipeCategories {
  const ids = new Set(
    RECIPE_CATEGORY_DIMENSIONS.flatMap(({ key }) => {
      const value = saved[key];
      return Array.isArray(value) ? value : [];
    }),
  );
  return Object.fromEntries(
    RECIPE_CATEGORY_DIMENSIONS.map(({ key }) => [
      key,
      recipeCategoryIds(key).filter((id) => ids.has(id)),
    ]),
  ) as unknown as RecipeCategories;
}

export type RecipeCategoryCounts = Record<
  RecipeCategoryKey,
  Partial<Record<RecipeCategoryId, number>>
>;

const matchesDimension = (chosen: readonly string[], own: readonly string[] | undefined): boolean =>
  chosen.length === 0 || chosen.some((id) => own?.includes(id));

/** ELLER innenfor en dimensjon, OG mellom dimensjonene. Uten valg slipper alt gjennom. */
export function matchesRecipeCategories(
  categories: RecipeCategories | undefined,
  chosen: RecipeCategories,
): boolean {
  return RECIPE_CATEGORY_DIMENSIONS.every(({ key }) =>
    matchesDimension(chosen[key], categories?.[key]),
  );
}

/**
 * Antall treff per kategori. `recipes` er oppskriftene som passer alle ANDRE søkekriterier. Valgene i de andre
 * dimensjonene regnes med, men ikke valgene i kategoriens egen, så leseren ser hva hvert alternativ gir.
 */
export function countRecipeCategories(
  recipes: readonly { categories?: RecipeCategories | undefined }[],
  chosen: RecipeCategories,
): RecipeCategoryCounts {
  return Object.fromEntries(
    RECIPE_CATEGORY_DIMENSIONS.map(({ key }) => {
      const counts: Record<string, number> = {};
      for (const { categories } of recipes) {
        if (!matchesRecipeCategories(categories, { ...chosen, [key]: [] })) continue;
        for (const id of categories?.[key] ?? []) counts[id] = (counts[id] ?? 0) + 1;
      }
      return [key, counts];
    }),
  ) as RecipeCategoryCounts;
}
