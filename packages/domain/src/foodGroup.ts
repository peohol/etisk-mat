import type { Ingredient, IngredientCategory } from "./ingredient";

/**
 * Matvaregruppen en ingrediens hører til når vi ser på et helt måltid (docs/plans/hele-maltider.md, del 1). Kategorien
 * holder ikke alene: potet er en grønnsak i butikken, men det mettende på tallerkenen.
 */
export const MEAL_COMPONENTS = {
  mettende: "noe mettende",
  protein: "en proteinkilde",
  gronnsaker: "grønnsaker",
} as const;
export type MealComponent = keyof typeof MEAL_COMPONENTS;
export const mealComponents = Object.keys(MEAL_COMPONENTS) as MealComponent[];

/** `ingen`: teller ikke i noen av delene, som fett, krydder og panering. */
export type FoodGroup = MealComponent | "ingen";

/** Kategoriene som ikke står her, rommer litt av alt. En slik ingrediens er ikke vurdert før den står i lista under. */
const GROUP_BY_CATEGORY: Partial<Record<IngredientCategory, FoodGroup>> = {
  korn: "mettende",
  grønnsak: "gronnsaker",
  frukt: "gronnsaker",
  belgfrukt: "protein",
  kjøtt: "protein",
  fisk_skalldyr: "protein",
  egg: "protein",
  meieri: "protein",
  nøtter_frø: "ingen",
  fett_olje: "ingen",
  krydder_urter: "ingen",
};

/** Ingrediensene der kategorien gir feil svar, eller ikke noe. Kunnskap eier lista, og en ny ingrediens er én id til. */
const INGREDIENTS_BY_GROUP: Record<FoodGroup, readonly string[]> = {
  mettende: ["ing-mvt-potet", "ing-mvt-sotpotet", "ing-mvt-kokebanan", "ing-hamburgerbrod"],
  protein: ["ing-mvt-tofu", "ing-mvt-plantebasert-middagsdeig"],
  gronnsaker: ["ing-salsa", "ing-pico-de-gallo"],
  ingen: [
    // Panering, strø og jevning.
    "ing-brodsmuler",
    "ing-panko",
    "ing-kokosflak",
    "ing-mvt-hvetemel",
    // Meieri som gir fett og ikke protein.
    "ing-mvt-smor",
    "ing-mvt-ghee",
    "ing-mvt-kremflote",
    "ing-mvt-matflote",
    "ing-creme-fraiche",
    "ing-mvt-kaffeflote",
    // Smak og væske.
    "ing-limesaft",
    "ing-mvt-sitronsaft",
    "ing-mvt-appelsinskall",
    "ing-mvt-vann",
    "ing-gronnsakskraft",
    "ing-fiskekraft",
    "ing-kyllingkraft",
    "ing-hvitvin",
    "ing-rodvin",
    "ing-sherry",
    "ing-kokosmelk",
    "ing-soyamelk",
    "ing-mvt-soyasaus",
    "ing-mvt-teriyakisaus",
    "ing-mvt-worcestersaus",
    "ing-kapers",
    "ing-mvt-miso",
    "ing-sterk-chilisaus",
    "ing-dijonsennep",
    "ing-mvt-majones",
    "ing-mvt-balsamicoeddik",
    "ing-mvt-eplecidereddik",
    "ing-vineddik",
    "ing-mvt-rodvinseddik",
    "ing-riseddik",
    "ing-mvt-havsalt",
    "ing-sukkerkulor",
    "ing-mvt-sukker",
    "ing-brunt-sukker",
    "ing-melasse",
    "ing-mork-sirup",
    "ing-eplejuice",
    "ing-eplejuicekonsentrat",
    "ing-lonnesirup",
    "ing-mvt-honning",
    "ing-mvt-rosiner",
    "ing-mvt-bakepulver",
    "ing-mvt-natron",
    "ing-mvt-peanottsmor",
    "ing-mvt-pinjekjerner",
  ],
};

const GROUP_BY_INGREDIENT: ReadonlyMap<string, FoodGroup> = new Map(
  Object.entries(INGREDIENTS_BY_GROUP).flatMap(([group, ids]) =>
    ids.map((id) => [id, group as FoodGroup] as const),
  ),
);

/** Gruppen ingrediensen hører til, eller `undefined` når det ikke er vurdert. */
export const foodGroupOf = ({
  id,
  category,
}: Pick<Ingredient, "id" | "category">): FoodGroup | undefined =>
  GROUP_BY_INGREDIENT.get(id) ?? GROUP_BY_CATEGORY[category];

/** Grønnsaker som gir smak. Oppgir oppskriften ingen mengde, er det for lite til å bety noe for måltidet. */
const FLAVOURINGS: ReadonlySet<string> = new Set([
  "ing-mvt-hvitlok",
  "ing-mvt-jalape-o",
  "ing-mvt-pepperrot",
  "ing-chili",
]);
export const isFlavouring = (ingredientId: string): boolean => FLAVOURINGS.has(ingredientId);
