import { Recipe, displayToCanonical } from "@etisk-mat/domain";
import type { DisplayUnit } from "@etisk-mat/domain";

// VIKTIG: Dette er eksempeldata for demonstrasjon. Hver oppskrift har en
// kilde (provenance), og data valideres mot Recipe-skjemaet ved innlasting.

const TIMESTAMP = "2026-06-06T00:00:00.000Z";

/** Bygger en oppskriftsingrediens og beregner kanonisk mengde fra visningsenheten. */
function ri(
  ingredientId: string,
  displayQuantity: number,
  displayUnit: DisplayUnit,
  note?: string,
) {
  const canonical = displayToCanonical(displayQuantity, displayUnit);
  return {
    ingredientId,
    displayQuantity,
    displayUnit,
    canonicalQuantity: canonical.quantity,
    canonicalUnit: canonical.unit,
    ...(note ? { note } : {}),
    optional: false,
  };
}

const rawRecipes = [
  {
    id: "recipe-eggerore-gulrot",
    title: "Eggerøre med revet gulrot",
    slug: "eggerore-med-revet-gulrot",
    description: "Enkel eggerøre med litt revet gulrot. Eksempeldata for demonstrasjon.",
    servings: 2,
    totalTimeMinutes: 10,
    pricePerServingNok: 12,
    ingredients: [
      ri("ing-egg", 200, "g"),
      ri("ing-gulrot", 60, "g", "revet"),
      ri("ing-rapsolje", 2, "ts"),
    ],
    equipment: ["Stekepanne", "Visp", "Rivjern", "Bolle"],
    preparationSteps: ["Visp eggene lett sammen i en bolle.", "Riv gulroten grovt."],
    cookingSteps: [
      "Varm rapsoljen i en panne på middels varme.",
      "Tilsett revet gulrot og stek i 2 minutter.",
      "Hell i eggene og rør forsiktig i 3 minutter til ønsket konsistens.",
    ],
    steps: [
      "Visp eggene lett sammen i en bolle.",
      "Riv gulroten grovt.",
      "Varm rapsoljen i en panne på middels varme.",
      "Tilsett revet gulrot og stek i 2 minutter.",
      "Hell i eggene og rør forsiktig i 3 minutter til ønsket konsistens.",
    ],
    source: {
      id: "src-demo-eggerore",
      sourceType: "manual_entry",
      title: "Eksempeloppskrift (intern demodata)",
      retrievedAt: TIMESTAMP,
      notes: "Eksempeldata – ikke en publisert oppskrift.",
    },
    tags: ["eksempel", "frokost"],
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
  {
    id: "recipe-rod-linsegryte",
    title: "Rød linsegryte med gulrot",
    slug: "rod-linsegryte-med-gulrot",
    description: "Enkel gryte med røde linser og gulrot. Eksempeldata for demonstrasjon.",
    servings: 4,
    totalTimeMinutes: 30,
    pricePerServingNok: 14,
    ingredients: [
      ri("ing-rode-linser", 200, "g"),
      ri("ing-gulrot", 150, "g", "i terninger"),
      ri("ing-rapsolje", 1, "ss"),
    ],
    equipment: ["Kjele", "Skjærebrett", "Kniv"],
    preparationSteps: ["Skyll de røde linsene godt.", "Skjær gulroten i terninger."],
    cookingSteps: [
      "Varm rapsoljen i en kjele på middels varme.",
      "Tilsett gulrot i terninger og surr i 3 minutter.",
      "Tilsett linser og vann, og la det småkoke i 20 minutter til alt er mørt.",
    ],
    steps: [
      "Skyll de røde linsene godt.",
      "Skjær gulroten i terninger.",
      "Varm rapsoljen i en kjele på middels varme.",
      "Tilsett gulrot i terninger og surr i 3 minutter.",
      "Tilsett linser og vann, og la det småkoke i 20 minutter til alt er mørt.",
    ],
    source: {
      id: "src-demo-linsegryte",
      sourceType: "manual_entry",
      title: "Eksempeloppskrift (intern demodata)",
      retrievedAt: TIMESTAMP,
      notes: "Eksempeldata – ikke en publisert oppskrift.",
    },
    tags: ["eksempel", "middag"],
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
];

export const exampleRecipes: Recipe[] = rawRecipes.map((raw) =>
  Recipe.parse({ ...raw, isExampleData: true }),
);
