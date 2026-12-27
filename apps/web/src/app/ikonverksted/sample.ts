import type { EquipmentGroup, Score, ScoreDimension } from "@etisk-mat/domain";
import type { RecipeCardChip } from "@/components/RecipeCard";

/* Kopi av tall, tekst og bilder slik de sto i appen 27.12.2026, så alle settene sammenlignes på nøyaktig det
 * samme innholdet. Bildene er de godkjente bildene, lagret i public/ikonverksted. Bare skår og sikkerhet er tatt
 * med; forklaringene hører til den ekte oppskriftssiden. */

export interface SampleRecipe {
  slug: string;
  title: string;
  description: string;
  totalTimeMinutes?: number;
  pricePerServingNok: number;
  priceRangeLowNok: number;
  priceRangeHighNok: number;
  dietChips: RecipeCardChip[];
  scores: Score[];
  imageUrl?: string;
}

function scoresFor(
  slug: string,
  values: readonly (readonly [ScoreDimension, value: number, confidence: number])[],
): Score[] {
  return values.map(([dimension, value, confidence]) => ({
    subjectType: "recipe",
    subjectId: `recipe-${slug}`,
    dimension,
    basis: "unspecified",
    value,
    confidence,
    formulaVersion: "kopi",
    dataVersion: "kopi",
    isExampleData: false,
    computedAt: "2026-12-27T05:12:59.000Z",
    explanation: { summary: "Se oppskriften.", factors: [], evidenceIds: [], caveats: [] },
  }));
}

const VEGETARIAN: RecipeCardChip[] = [{ kind: "neutral", icon: "leaf", label: "Vegetarisk" }];

export const GREEK_SALAD: SampleRecipe = {
  slug: "gresk-salat-med-vannmelon-og-feta",
  title: "Gresk salat med vannmelon og feta",
  description: "Frisk salat med vannmelon, fetaost og rødløk, vendt i olivenolje og balsamico.",
  pricePerServingNok: 59.1,
  priceRangeLowNok: 44.5,
  priceRangeHighNok: 67.1,
  imageUrl: "/ikonverksted/gresk-salat.webp",
  dietChips: VEGETARIAN,
  scores: scoresFor("gresk-salat-med-vannmelon-og-feta", [
    ["health", 53.0, 0.78],
    ["environment", 43.2, 0.65],
    ["welfare", 81.4, 0.3],
    ["ethics", 57.3, 0.52],
  ]),
};

export const TZATZIKI: SampleRecipe = {
  slug: "tzatziki",
  title: "Tzatziki",
  description:
    "Gresk yoghurtsaus med agurk, hvitløk og dill. God som dip, til pita eller som tilbehør til grillmat.",
  pricePerServingNok: 26.9,
  priceRangeLowNok: 24.3,
  priceRangeHighNok: 28.3,
  imageUrl: "/ikonverksted/tzatziki.webp",
  dietChips: VEGETARIAN,
  scores: scoresFor("tzatziki", [
    ["health", 63.9, 0.85],
    ["environment", 69.9, 0.71],
    ["welfare", 80.5, 0.3],
    ["ethics", 71.5, 0.55],
  ]),
};

export const OMELETTE: SampleRecipe = {
  slug: "osteomelett",
  title: "Osteomelett",
  description: "Omelett av egg fylt med revet ost, stekt i smør.",
  pricePerServingNok: 21.5,
  priceRangeLowNok: 14.8,
  priceRangeHighNok: 24.6,
  dietChips: VEGETARIAN,
  scores: scoresFor("osteomelett", [
    ["health", 49.2, 0.7],
    ["environment", 29.3, 0.68],
    ["welfare", 59.2, 0.27],
    ["ethics", 43.8, 0.5],
  ]),
};

export const VEGETABLE_SOUP: SampleRecipe = {
  slug: "gronnsaksuppe",
  title: "Grønnsaksuppe",
  description:
    "Enkel, klassisk grønnsaksuppe med løk, rotgrønnsaker og selleri, servert over ristet brød.",
  totalTimeMinutes: 15,
  pricePerServingNok: 9.7,
  priceRangeLowNok: 9.4,
  priceRangeHighNok: 10.9,
  dietChips: VEGETARIAN,
  scores: scoresFor("gronnsaksuppe", [
    ["health", 75.6, 0.85],
    ["environment", 82.9, 0.24],
    ["welfare", 94.7, 0.3],
    ["ethics", 84.5, 0.38],
  ]),
};

/** Utstyret i falafel, som har med alle de tre utstyrsmotivene. */
export const FALAFEL_EQUIPMENT: EquipmentGroup[] = [
  {
    category: { id: "cutting", label: "Kniver og skjæreutstyr", icon: "knife" },
    items: [
      { name: "Kniv", position: 3 },
      { name: "Skjærefjøl", position: 4 },
    ],
  },
  {
    category: { id: "tools", label: "Redskaper", icon: "utensils" },
    items: [
      { name: "Dørslag", position: 2 },
      { name: "Stekespade", position: 8 },
    ],
  },
  {
    category: { id: "measuring", label: "Måleutstyr", icon: "measuringJug" },
    items: [
      { name: "Målebeger", position: 6 },
      { name: "Måleskjeer", position: 7 },
      { name: "Kjøkkenvekt", position: 5 },
    ],
  },
  {
    category: { id: "bowls", label: "Boller, skåler og fat", icon: "bowl" },
    items: [
      { name: "Kikertbolle", position: 9 },
      { name: "Grønnsaksbolle", position: 10 },
      { name: "Krydderskål", position: 11 },
      { name: "Melskål", position: 12 },
      { name: "Tallerken", position: 13 },
    ],
  },
  {
    category: { id: "pots", label: "Gryter og panner", icon: "pot" },
    items: [{ name: "Stekepanne", position: 1 }],
  },
  {
    category: { id: "appliances", label: "Kjøkkenapparater", icon: "blender" },
    items: [{ name: "Foodprosessor", position: 0 }],
  },
  {
    category: { id: "other", label: "Annet", icon: "more" },
    items: [{ name: "Husholdningspapir", position: 14 }],
  },
];
