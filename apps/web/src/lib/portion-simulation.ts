import { valueForMoney } from "@etisk-mat/scoring";
import { RECIPE_CATEGORY_DIMENSIONS, type CookedForm, type Recipe } from "@etisk-mat/domain";
import {
  FINDING_CATEGORIES,
  MEAL_PARTS,
  type FindingCategory,
  type MealPart,
  type PortionAssessment,
  type RecipePortionAssessment,
  type ReferenceRange,
} from "@/lib/portion-assessment";
import {
  corrected,
  energyNormalizedServings,
  kcalPerServing,
  personalFactor,
  portionSignals,
  suggestedServings,
  withServings,
  type EnergyBasis,
  type PortionCase,
  type SuggestedServings,
} from "@/lib/portion-models";
import { quantityReport } from "@/lib/quantity-report";
import type { RecipeView } from "@/lib/recipe-data";
import { itemsOf } from "@/lib/shopping-list/trips";
import { recipeContributions } from "@/lib/shopping-list/contributions";
import { aggregateShoppingList } from "@/lib/shopping-list/aggregate";
import { median, rankCorrelation, ranks } from "@/lib/value-for-money-simulation";

/* Simuleringen av porsjonsmodellene (docs/plans/porsjonssystem/simulering.md). Samme oppskrifter, priser, næringsdata og
   parametere i alle modellene, så bare porsjonene skiller dem. Brukes ikke av nettstedet. */

export const MODELS = {
  A: "Dagens porsjoner",
  B: "Dagens etter retting av feil",
  C: "Lik energi per måltid",
  D: "Energiintervall og vurdering",
  E: "Kombinert modell",
} as const;
export type ModelKey = keyof typeof MODELS;
const MODEL_KEYS = Object.keys(MODELS) as ModelKey[];
/** Fra denne endringen i porsjonen regner vi den som vesentlig. */
const SUBSTANTIAL = 0.25;

export interface Portion {
  servings: number;
  view: RecipeView;
  kcal: number;
  nok: number | null;
  health: number | null;
  ethics: number | null;
}
export interface SimulatedDish {
  title: string;
  assessment: RecipePortionAssessment;
  /** Grunnlaget etter rettelsene, slik modell B–E bruker det. */
  portionCase: PortionCase;
  models: Record<ModelKey, Portion>;
  suggested: SuggestedServings | undefined;
}

type ViewOf = (recipe: Recipe) => RecipeView;
type CookedFormOf = (ingredientId: string) => CookedForm | undefined;

function portionOf(recipe: Recipe, viewOf: ViewOf): Portion {
  const view = viewOf(recipe);
  const score = (dimension: string) =>
    view.scores.find((candidate) => candidate.dimension === dimension)?.value ?? null;
  if (view.energyPerServingKcal === null) throw new Error(`${recipe.title} mangler energi.`);
  return {
    servings: recipe.servings,
    view,
    kcal: view.energyPerServingKcal,
    nok: view.comparablePriceNok ?? null,
    health: score("health"),
    ethics: score("ethics"),
  };
}

/** Hvor mye av energien som følger hver person, og hvor mye som deles på dem. */
export function energyBasis(
  recipe: Recipe,
  { view, kcal }: Pick<Portion, "view" | "kcal">,
): EnergyBasis {
  const perPersonKcal = recipe.ingredients.reduce(
    (sum, { gramPerServing }, index) =>
      gramPerServing === undefined
        ? sum
        : sum + (view.ingredientContributions[index]?.nutrients.kcal ?? 0) / recipe.servings,
    0,
  );
  return { perPersonKcal, sharedKcal: (kcal - perPersonKcal) * recipe.servings };
}

/** Ferdig vekt av tilbehøret hver person får. Tørr ris og pasta regnes om til kokt med Matvaretabellens forhold. */
export const cookedPerPersonGrams = (
  { ingredients }: Pick<Recipe, "ingredients">,
  cookedFormOf: CookedFormOf,
): number =>
  ingredients.reduce(
    (sum, { ingredientId, gramPerServing = 0 }) =>
      sum + gramPerServing / (cookedFormOf(ingredientId)?.dryFraction ?? 1),
    0,
  );

const sidesKcal = ({ eatenWith }: RecipePortionAssessment) =>
  eatenWith.reduce((sum, { kcalPerServing }) => sum + kcalPerServing, 0);

export function simulateDish(
  recipe: Recipe,
  assessment: RecipePortionAssessment,
  { references }: Pick<PortionAssessment, "references">,
  viewOf: ViewOf,
  cookedFormOf: CookedFormOf,
): SimulatedDish {
  const right = corrected(
    recipe,
    assessment.corrections.map(({ change }) => change),
  );
  const B = portionOf(right, viewOf);
  const energy = energyBasis(right, B);
  const portionCase: PortionCase = {
    servings: right.servings,
    energy,
    cookedGrams: assessment.cookedGrams,
    cookedPerPersonGrams: cookedPerPersonGrams(right, cookedFormOf),
    mealPart: assessment.mealPart,
    primaryMeal: assessment.primaryMeal,
    sidesKcal: sidesKcal(assessment),
    typicalGrams: assessment.typicalGrams,
  };
  const meal = assessment.primaryMeal && references.meals[assessment.primaryMeal];
  const divided = (servings: number) => portionOf(withServings(right, servings), viewOf);
  return {
    title: recipe.title,
    assessment,
    portionCase,
    models: {
      A: portionOf(recipe, viewOf),
      B,
      C: meal ? divided(energyNormalizedServings(energy, meal)) : B,
      D: divided(assessment.modelD.servings),
      E: divided(assessment.modelE.servings),
    },
    suggested: suggestedServings(portionCase, references),
  };
}

const number = (value: number | null | undefined, digits = 0) =>
  value == null
    ? "–"
    : value.toLocaleString("nb-NO", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
        useGrouping: false,
      });
const MEALS = RECIPE_CATEGORY_DIMENSIONS.find(({ key }) => key === "meals")!.categories;
const mealLabel = (id: string | undefined) =>
  MEALS.find((meal) => meal.id === id)?.label.toLowerCase() ?? "–";
const percent = (value: number) => `${number(value * 100)} %`;
const table = (head: readonly string[], rows: readonly (readonly (string | number)[])[]) =>
  [head, head.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");
const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / (values.length || 1);

const isMain = ({ models }: SimulatedDish) =>
  models.A.view.categories?.servingRoles.includes("hovedrett") === true;
const isDinner = ({ assessment }: SimulatedDish) => assessment.primaryMeal === "middag";
const isPart = (part: MealPart) => (dish: SimulatedDish) => dish.assessment.mealPart === part;
const GROUPS: readonly [string, (dish: SimulatedDish) => boolean][] = [
  ["Alle", () => true],
  ["Hovedretter", isMain],
  ["Hovedretter til middag", (dish) => isMain(dish) && isDinner(dish)],
  ["Selvstendige middager", (dish) => isPart("selvstendig")(dish) && isDinner(dish)],
  ["Middager som trenger tilbehør", (dish) => isPart("trenger_tilbehor")(dish) && isDinner(dish)],
];

const isSubstantial = (ratio: number) => Math.abs(Math.log(ratio)) >= Math.log(1 + SUBSTANTIAL);

function distributionSection(dishes: readonly SimulatedDish[]): string {
  const rowsFor = (
    label: string,
    group: readonly SimulatedDish[],
    kcalOf: (dish: SimulatedDish, model: ModelKey) => number,
    withPrice: boolean,
  ) =>
    group.length === 0
      ? []
      : MODEL_KEYS.map((model) => {
          const kcal = group.map((dish) => kcalOf(dish, model));
          const nok = withPrice ? group.flatMap(({ models }) => models[model].nok ?? []) : [];
          return [
            label,
            group.length,
            model,
            number(Math.min(...kcal)),
            number(median(kcal)),
            number(Math.max(...kcal)),
            number(Math.max(...kcal) / Math.min(...kcal), 1),
            nok.length > 0 ? number(median(nok)) : "–",
            nok.length > 0 ? number(Math.max(...nok)) : "–",
          ];
        });
  return table(
    [
      "Gruppe",
      "Retter",
      "Modell",
      "kcal: lavest",
      "median",
      "høyest",
      "Høyest delt på lavest",
      "Kr: median",
      "høyest",
    ],
    [
      ...GROUPS.flatMap(([label, belongs]) =>
        rowsFor(label, dishes.filter(belongs), (dish, model) => dish.models[model].kcal, true),
      ),
      ...rowsFor(
        "Hele middagen, med tilbehøret retten trenger",
        dishes.filter((dish) => isMain(dish) && isDinner(dish)),
        (dish, model) => dish.models[model].kcal + (dish.portionCase.sidesKcal ?? 0),
        false,
      ),
    ],
  );
}

function changeSection(dishes: readonly SimulatedDish[], references: References): string {
  return table(
    [
      "Modell",
      "Nytt porsjonstall",
      `Endret minst ${percent(SUBSTANTIAL)}`,
      "Største økning",
      "Største reduksjon",
      "Utenfor kontrollen",
    ],
    MODEL_KEYS.filter((model) => model !== "A").map((model) => {
      const ratios = dishes.map((dish) => dish.models[model].kcal / dish.models.A.kcal);
      const biggest = (pick: (...values: number[]) => number) => {
        const ratio = pick(...ratios);
        const { title } = dishes[ratios.indexOf(ratio)]!;
        return Math.abs(ratio - 1) < 0.005 ? "–" : `×${number(ratio, 2)} (${title})`;
      };
      return [
        `${model}. ${MODELS[model]}`,
        dishes.filter(({ models }) => models[model].servings !== models.A.servings).length,
        ratios.filter(isSubstantial).length,
        biggest(Math.max),
        biggest(Math.min),
      ].concat(dishes.filter((dish) => signalsIn(dish, model, references).length > 0).length);
    }),
  );
}

type References = PortionAssessment["references"];
const signalsIn = (dish: SimulatedDish, model: ModelKey, references: References) =>
  portionSignals(dish.portionCase, references, dish.models[model].servings);

const worth = (dish: SimulatedDish, model: ModelKey) =>
  valueForMoney({ ethics: dish.models[model].ethics, nokPerServing: dish.models[model].nok }) ?? -1;
const rankIn = (dishes: readonly SimulatedDish[], model: ModelKey) =>
  ranks(dishes, (dish) => worth(dish, model));

function rankingSection(dishes: readonly SimulatedDish[]): string {
  return table(
    [
      "Retter som sammenlignes",
      "Modell",
      "Samsvar med A",
      "Plasser flyttet i snitt",
      "Største flytting",
      "Fem øverste",
    ],
    GROUPS.filter(([label]) => label !== "Middager som trenger tilbehør").flatMap(
      ([label, belongs]) => {
        const group = dishes.filter(belongs);
        if (group.length < 3) return [];
        const before = rankIn(group, "A");
        return MODEL_KEYS.map((model) => {
          const after = rankIn(group, model);
          const moves = group.map((dish) => after.get(dish)! - before.get(dish)!);
          const most = Math.max(...moves.map(Math.abs));
          const moved = group[moves.findIndex((move) => Math.abs(move) === most)]!;
          return [
            `${label} (${group.length})`,
            model,
            number(rankCorrelation(before, after), 2),
            number(mean(moves.map(Math.abs)), 1),
            most === 0 ? "–" : `${most} (${moved.title})`,
            [...after]
              .slice(0, 5)
              .map(([{ title }]) => shortTitle(title))
              .join(", "),
          ];
        });
      },
    ),
  );
}

/** «Ris med svarte bønner, tomat og chili» blir «Ris med svarte bønner». */
const shortTitle = (title: string) => title.split(/,| \(/u)[0]!;

function dishSection(dishes: readonly SimulatedDish[], references: References): string {
  const rank = { A: rankIn(dishes, "A"), E: rankIn(dishes, "E") };
  return table(
    [
      "Rett",
      "Rolle i måltidet",
      ...MODEL_KEYS.map((model) => `Porsjoner ${model}`),
      ...MODEL_KEYS.map((model) => `kcal ${model}`),
      "Kr A",
      "Kr E",
      "Plass A",
      "Plass E",
      "Signal i dag",
    ],
    dishes.map((dish) => [
      dish.title,
      dish.assessment.mealPart.replace("_", " ").replace("tilbehor", "tilbehør"),
      ...MODEL_KEYS.map((model) => dish.models[model].servings),
      ...MODEL_KEYS.map((model) => number(dish.models[model].kcal)),
      number(dish.models.A.nok),
      number(dish.models.E.nok),
      rank.A.get(dish)!,
      rank.E.get(dish)!,
      signalsIn(dish, "B", references).join(", ") || "–",
    ]),
  );
}

function scoreSection(
  dishes: readonly SimulatedDish[],
  recipes: ReadonlyMap<string, Recipe>,
  viewOf: ViewOf,
): string {
  const rows = MODEL_KEYS.filter((model) => model !== "A" && model !== "B").map((model) => {
    const change = (dimension: "health" | "ethics") => {
      const values = dishes.map(
        ({ models }) => (models[model][dimension] ?? 0) - (models.B[dimension] ?? 0),
      );
      const most = values.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
      return most === 0 ? "0" : `${number(most, 1)} (${dishes[values.indexOf(most)]!.title})`;
    };
    return [`${model} mot B`, change("health"), change("ethics")];
  });
  // Bare antallet endres. Tilbehør regnet per person holdes fast, ellers endres også innholdet i retten.
  const only = (factor: number) =>
    dishes.map((dish) => {
      const recipe = recipes.get(dish.assessment.recipeId)!;
      const fixed = {
        ...recipe,
        ingredients: recipe.ingredients.map(({ gramPerServing: _perPerson, ...line }) => line),
      };
      const views = [fixed, { ...fixed, servings: recipe.servings * factor }].map(viewOf);
      return (dimension: string) => {
        const [before, after] = views.map(
          ({ scores }) => scores.find((score) => score.dimension === dimension)?.value ?? 0,
        );
        return Math.abs(after! - before!);
      };
    });
  const sensitivity = (
    [
      ["Halvt porsjonstall", 0.5],
      ["Dobbelt porsjonstall", 2],
    ] as const
  ).map(([label, factor]) => {
    const changes = only(factor);
    return [
      label,
      ...["health", "environment", "welfare", "ethics"].map((dimension) =>
        number(Math.max(...changes.map((change) => change(dimension))), 1),
      ),
    ];
  });
  return `${table(["Modell", "Helse: største endring", "Etikk: største endring"], rows)}

Når bare porsjonstallet endres, og innholdet i retten er det samme (største endring i poeng):

${table(["Endring", "Helse", "Miljø", "Dyrevelferd", "Etikk"], sensitivity)}`;
}

const TARGETS = [400, 600, 800];
/** Energimålet gjelder middagen. Retter til andre måltider har en annen referanse og er ikke med. */
const TARGET_MEAL = "middag";
function personalSection(dishes: readonly SimulatedDish[], references: References): string {
  const reference = references.meals[TARGET_MEAL];
  if (!reference) return "Referansen for middag mangler.";
  const spread = (values: readonly number[], digits: number) =>
    `${number(Math.min(...values), digits)}–${number(Math.max(...values), digits)}`;
  const forDinner = dishes.filter(({ assessment }) => assessment.primaryMeal === TARGET_MEAL);
  return GROUPED_PARTS.map(({ label, parts }) => {
    const group = forDinner.filter(({ assessment }) => parts.includes(assessment.mealPart));
    if (group.length === 0) return "";
    const rows = TARGETS.flatMap((target) => {
      return (
        [
          ["A, målet gjelder hver rett (som i dag)", "A", () => target],
          ["E, målet gjelder hver rett", "E", () => target],
          [
            "E, målet gjelder måltidet",
            "E",
            (dish: SimulatedDish) =>
              dish.models.E.kcal *
              personalFactor(
                target,
                { ...dish.portionCase, servings: dish.models.E.servings },
                reference,
              ),
          ],
        ] as const
      ).map(([way, model, kcalOf]) => {
        const kcals = group.map(kcalOf);
        const factors = group.map((dish, index) => kcals[index]! / dish.models[model].kcal);
        return [
          `${target} kcal`,
          way,
          `×${spread(factors, 2)}`,
          factors.filter((factor) => factor > 2 || factor < 0.5).length,
          spread(kcals, 0),
        ];
      });
    });
    return `**${label} (${group.length} retter til middag)**

${table(["Mål", "Måte å regne på", "Skalering av retten", "Mer enn doblet eller halvert", "kcal fra retten"], rows)}`;
  })
    .filter(Boolean)
    .join("\n\n");
}
const GROUPED_PARTS: readonly { label: string; parts: readonly MealPart[] }[] = [
  { label: "Hele måltider", parts: ["selvstendig"] },
  { label: "Retter som trenger noe ved siden av", parts: ["trenger_tilbehor"] },
  { label: "Tilbehør og annet", parts: ["tilbehor", "annet"] },
];

const PEOPLE = [1, 2, 4];
function kitchenSection(dishes: readonly SimulatedDish[]): string {
  return table(
    [
      "Modell",
      "Personer",
      "Linjer utenfor toleransen",
      "Tungvinte mål",
      "Hele retten avviker i vekt (snitt)",
      "Kjøpt utover behovet",
    ],
    (["B", "C", "E"] as const).flatMap((model) =>
      PEOPLE.map((people) => {
        const reports = dishes.map(({ models }) => quantityReport([models[model].view], [people]));
        const lines = reports.flatMap((report) => report.lines);
        const flagged = (flag: string) =>
          `${lines.filter(({ flags }) => flags.some((own) => own === flag)).length} av ${lines.length}`;
        const surplus = dishes.map(({ models }) => {
          const { view } = models[model];
          return bought(view, people / view.servings);
        });
        const needed = surplus.reduce((sum, { need }) => sum + need, 0);
        return [
          model,
          people,
          flagged("utenfor toleransen"),
          flagged("tungvint mål"),
          `${number(100 * mean(reports.flatMap(({ recipes }) => recipes.flatMap(({ mass }) => (mass === undefined ? [] : [Math.abs(mass)])))), 1)} %`,
          percent(surplus.reduce((sum, { cost }) => sum + cost, 0) / needed - 1),
        ];
      }),
    ),
  );
}

/** Prisen på det man må kjøpe og det man bruker, for varene der vi vet hvordan de selges. */
function bought(view: RecipeView, scale: number): { need: number; cost: number } {
  const list = aggregateShoppingList({
    contributions: recipeContributions(view, scale, undefined),
    metaById: new Map(
      view.ingredients.map(({ ingredientId, name, category }) => [
        ingredientId,
        { name, category },
      ]),
    ),
    checkedIngredientIds: new Set(),
    categoryOrder: [...new Set(view.ingredients.map(({ category }) => category))],
    categoryLabels: {} as never,
  });
  return itemsOf(list).reduce(
    (sum, { purchase, priceCentralNok: cost }) =>
      purchase && cost ? { need: sum.need + cost / purchase.ratio, cost: sum.cost + cost } : sum,
    { need: 0, cost: 0 },
  );
}

/** Er energien i retten feil med så mye, i hvor mange retter endres svaret? */
const ENERGY_ERRORS = [0.1, 0.2, 0.3];
type Shift = (portion: PortionCase, references: References) => [PortionCase, References];
/** Noe som kan være annerledes. Retten teller når minst én av variantene gir et annet svar. */
interface Scenario {
  label: string;
  amount: string;
  variants: readonly Shift[];
}
const scaled = <T extends object>(values: T, factor: number): T =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      typeof value === "number" ? value * factor : value,
    ]),
  ) as T;
const eachScaled = <T extends object>(ranges: T, factor: number): T =>
  Object.fromEntries(
    Object.entries(ranges).map(([key, range]) => [key, scaled(range as object, factor)]),
  ) as T;
const bothWays = (label: string, error: number, shift: (factor: number) => Shift): Scenario => ({
  label,
  amount: `±${percent(error)}`,
  variants: [1 - error, 1 + error].map(shift),
});
const dinnerRange = (label: string, change: (now: ReferenceRange) => ReferenceRange): Scenario => ({
  label,
  amount: `referanse ${OTHER_DINNER} kcal`,
  variants: [
    (portion, references) => {
      const now = references.meals[TARGET_MEAL];
      return [
        portion,
        now
          ? { ...references, meals: { ...references.meals, [TARGET_MEAL]: change(now) } }
          : references,
      ];
    },
  ],
});
const OTHER_DINNER = 650;
const SCENARIOS: readonly Scenario[] = [
  ...ENERGY_ERRORS.map((error) =>
    bothWays("Energien i retten", error, (factor) => (portion, references) => [
      { ...portion, energy: scaled(portion.energy, factor) },
      references,
    ]),
  ),
  bothWays("Ferdig vekt", 0.2, (factor) => (portion, references) => [
    {
      ...portion,
      cookedGrams: portion.cookedGrams && scaled(portion.cookedGrams, factor),
      cookedPerPersonGrams: (portion.cookedPerPersonGrams ?? 0) * factor,
    },
    references,
  ]),
  bothWays("Alle referansene for energi og vekt", 0.1, (factor) => (portion, references) => [
    portion,
    {
      ...references,
      meals: eachScaled(references.meals, factor),
      cookedGrams: eachScaled(references.cookedGrams, factor),
    },
  ]),
  dinnerRange("Middag: bare referansen", (now) => ({ ...now, reference: OTHER_DINNER })),
  dinnerRange("Middag: referansen, og grensene i samme forhold", (now) =>
    scaled(now, OTHER_DINNER / now.reference),
  ),
  dinnerRange("Middag: referansen, og begge grensene 50 kcal opp", ({ low, reference, high }) => {
    const step = OTHER_DINNER - reference;
    return { low: low + step, reference: OTHER_DINNER, high: high + step };
  }),
];

function robustnessSection(dishes: readonly SimulatedDish[], references: References): string {
  const energyNormalized = ({ energy, primaryMeal }: PortionCase, given: References) => {
    const meal = primaryMeal && given.meals[primaryMeal];
    return meal ? energyNormalizedServings(energy, meal) : null;
  };
  const changed = (
    { variants }: Scenario,
    answer: (portion: PortionCase, given: References, dish: SimulatedDish) => unknown,
  ) =>
    `${
      dishes.filter((dish) => {
        const now = answer(dish.portionCase, references, dish);
        return variants.some(
          (shift) => answer(...shift(dish.portionCase, references), dish) !== now,
        );
      }).length
    } av ${dishes.length}`;
  return table(
    [
      "Hva som er annerledes",
      "Hvor mye",
      "C: annet porsjonstall",
      "Regelen i E: annet porsjonstall",
      "Kontrollen på E: annet signal",
    ],
    SCENARIOS.map((scenario) => [
      scenario.label,
      scenario.amount,
      changed(scenario, energyNormalized),
      changed(scenario, (portion, given) => suggestedServings(portion, given)?.servings),
      changed(scenario, (portion, given, dish) =>
        portionSignals(portion, given, dish.models.E.servings).join(),
      ),
    ]),
  );
}

const suggestionText = (suggested: SuggestedServings | undefined) =>
  suggested === undefined
    ? "ingen"
    : `${suggested.servings}${suggested.accepted.length > 0 ? ` (unntak: ${suggested.accepted.join(", ")})` : ""}`;

function ruleSection(dishes: readonly SimulatedDish[], references: References): string {
  const isWithinSpan = ({ suggested, assessment: { modelE } }: SimulatedDish) =>
    suggested !== undefined &&
    suggested.servings >= modelE.low &&
    suggested.servings <= modelE.high;
  const different = dishes.filter(
    ({ suggested, assessment }) => suggested?.servings !== assessment.modelE.servings,
  );
  const flagged = (model: ModelKey) =>
    dishes.filter((dish) => signalsIn(dish, model, references).length > 0).length;
  const of = (count: number) => `**${count} av ${dishes.length}**`;
  return `Kontrollen gir signal på ${of(flagged("B"))} retter med dagens porsjoner, og på ${of(flagged("E"))} med modell E, der avviket er begrunnet.

Regelens eget forslag er likt Kunnskaps valg i ${of(dishes.length - different.length)} retter, og ligger innenfor det Kunnskap regner som
rimelig, i ${of(dishes.filter(isWithinSpan).length)}. Samsvaret er ikke et uavhengig bevis: Kunnskap har brukt de samme grensene. Ulikt antall:

${table(
  [
    "Rett",
    "Porsjoner i dag",
    "Regelens forslag",
    "Kunnskap (rimelig spenn)",
    "Kunnskaps begrunnelse",
  ],
  different.map(({ title, portionCase, suggested, assessment: { modelE } }) => [
    title,
    portionCase.servings,
    suggestionText(suggested),
    `${modelE.servings} (${modelE.low}–${modelE.high})`,
    modelE.exception ? `${modelE.reason} ${modelE.exception}` : modelE.reason,
  ]),
)}`;
}

/** Oppdiktede retter som prøver tilfeller biblioteket ikke har. Tallene er omtrentlige og valgt for å være realistiske. */
export const SYNTHETIC: readonly (PortionCase & { title: string })[] = [
  {
    title: "Klar grønnsaksbuljong med urter",
    servings: 4,
    energy: { sharedKcal: 200, perPersonKcal: 0 },
    cookedGrams: { low: 1200, high: 1500 },
    mealPart: "trenger_tilbehor",
    primaryMeal: "middag",
  },
  {
    title: "Stor gryte med rotgrønnsaker og bønner",
    servings: 4,
    energy: { sharedKcal: 1280, perPersonKcal: 0 },
    cookedGrams: { low: 2100, high: 2500 },
    mealPart: "selvstendig",
    primaryMeal: "middag",
  },
  {
    title: "Langpannepizza",
    servings: 2,
    energy: { sharedKcal: 3400, perPersonKcal: 0 },
    cookedGrams: { low: 1300, high: 1500 },
    mealPart: "selvstendig",
    primaryMeal: "middag",
  },
  {
    title: "24 kjøttkaker uten tilbehør",
    servings: 24,
    energy: { sharedKcal: 1900, perPersonKcal: 0 },
    cookedGrams: { low: 850, high: 1000 },
    mealPart: "trenger_tilbehor",
    primaryMeal: "middag",
  },
  {
    title: "Havregrøt",
    servings: 1,
    energy: { sharedKcal: 300, perPersonKcal: 0 },
    cookedGrams: { low: 350, high: 420 },
    mealPart: "selvstendig",
    primaryMeal: "frokost",
  },
  {
    title: "Nøtteblanding",
    servings: 4,
    energy: { sharedKcal: 2400, perPersonKcal: 0 },
    cookedGrams: { low: 390, high: 400 },
    mealPart: "annet",
    primaryMeal: "mellommaltid",
  },
  {
    title: "Pestosaus",
    servings: 4,
    energy: { sharedKcal: 1500, perPersonKcal: 0 },
    cookedGrams: { low: 280, high: 300 },
    mealPart: "tilbehor",
    primaryMeal: "middag",
  },
  {
    title: "Kremet pasta med bacon",
    servings: 3,
    energy: { sharedKcal: 3300, perPersonKcal: 0 },
    cookedGrams: { low: 1200, high: 1400 },
    mealPart: "selvstendig",
    primaryMeal: "middag",
  },
];
function syntheticSection(references: References): string {
  return table(
    [
      "Oppdiktet rett",
      "Porsjoner",
      "kcal",
      "Gram ferdig",
      "Signal",
      "C: porsjoner",
      "C: gram ferdig",
      "Regelens forslag",
    ],
    SYNTHETIC.map((dish) => {
      const meal = references.meals[dish.primaryMeal!];
      const c = meal && energyNormalizedServings(dish.energy, meal);
      const grams = (servings: number) =>
        `${number(dish.cookedGrams!.low / servings)}–${number(dish.cookedGrams!.high / servings)}`;
      return [
        dish.title,
        dish.servings,
        number(kcalPerServing(dish.energy, dish.servings)),
        grams(dish.servings),
        portionSignals(dish, references).join(", ") || "–",
        c ?? "–",
        c ? grams(c) : "–",
        suggestionText(suggestedServings(dish, references)),
      ];
    }),
  );
}

function referenceSection({ meals, mainPartShare, cookedGrams }: References): string {
  const range = (
    { low, reference, high }: { low: number; reference: number; high: number },
    digits = 0,
  ) => [number(low, digits), number(reference, digits), number(high, digits)];
  return table(
    ["Mål", "Lavest", "Referanse", "Høyest"],
    [
      ...Object.entries(meals).map(([meal, value]) => [
        `Energi, ${mealLabel(meal)} (kcal)`,
        ...range(value!),
      ]),
      ["Hoveddelens andel når retten trenger tilbehør", ...range(mainPartShare, 2)],
      ...Object.entries(cookedGrams).map(([part, value]) => [
        `Ferdig mat, ${MEAL_PARTS[part as MealPart].toLowerCase()} (g)`,
        ...range(value!),
      ]),
    ],
  );
}

export function simulationReport(
  dishes: readonly SimulatedDish[],
  references: References,
  recipes: ReadonlyMap<string, Recipe>,
  viewOf: ViewOf,
): string {
  return `# Simulering av porsjonsmodellene

Laget av \`pnpm porsjoner:utred simuler\`, ikke rediger for hånd. ${dishes.length} retter på nettstedet, med de samme prisene, næringstallene og
parameterne i «Mest for pengene» i alle modellene. Forklaringen står i [utredningen](README.md).

${table(
  ["Modell", "Hva den gjør"],
  MODEL_KEYS.map((model) => [model, MODELS[model]]),
)}

B–E bygger på de rettede oppskriftene. Et porsjonstall er alltid helt, så ingen modell treffer referansen nøyaktig.

## Grensene som er brukt

${referenceSection(references)}

## Fordeling

${distributionSection(dishes)}

## Endringer fra i dag

${changeSection(dishes, references)}

## Hver rett

Plass er rangeringen i «Mest for pengene» blant alle rettene.

${dishSection(dishes, references)}

## «Mest for pengene»

${rankingSection(dishes)}

## Skårene

${scoreSection(dishes, recipes, viewOf)}

## Eget kcal-mål

${personalSection(dishes, references)}

## På kjøkkenet og i butikken

Mengdene er valgt av appens egen motor for praktiske mengder. «Kjøpt utover behovet» gjelder varene der vi vet pakningen eller om de
selges enkeltvis, for én rett alene.

${kitchenSection(dishes)}

## Når tallene er usikre

${robustnessSection(dishes, references)}

## Kan regelen gjøre jobben alene?

${ruleSection(dishes, references)}

## Oppdiktede retter

Eksemplene er **ikke ekte oppskrifter**. De prøver tilfeller biblioteket mangler.

${syntheticSection(references)}
`;
}

/** Tabellen med alle rettene og funnene, laget av vurderingen og uttrekket. */
export function revisionTable(dishes: readonly SimulatedDish[]): string {
  const counts = (Object.keys(FINDING_CATEGORIES) as FindingCategory[]).map((category) => [
    category,
    FINDING_CATEGORIES[category],
    dishes.filter(({ assessment }) =>
      assessment.findings.some((finding) => finding.category === category),
    ).length,
  ]);
  return `# Gjennomgang av porsjonene i alle oppskriftene

Laget av \`pnpm porsjoner:utred simuler\` fra [vurdering.json](vurdering.json) (Kunnskap) og appens egne tall, ikke rediger for hånd.
Alle tall er per porsjon i dag, unntatt «kcal i alt».

${table(["Kategori", "Betydning", "Retter"], counts)}

## Tall per rett

Råvekt er summen av råvarene, med vann fra ingredienslista. Ferdig vekt er et anslag.

${table(
  [
    "Rett",
    "Kilden sier",
    "Porsjoner",
    "kcal i alt",
    "kcal",
    "Råvekt (g)",
    "Ferdig vekt (g)",
    "kcal per 100 g råvare",
    "Protein (g)",
    "Kr",
    "Hovedmåltid",
    "Rolle i måltidet",
  ],
  dishes.map(({ title, assessment, models: { A } }) => {
    const grams = A.view.ingredientContributions.reduce(
      (sum, line) => sum + (line.eatenGrams ?? 0),
      0,
    );
    const protein = A.view.ingredientContributions.reduce(
      (sum, line) => sum + (line.nutrients.g_protein ?? 0),
      0,
    );
    const { cookedGrams } = assessment;
    return [
      title,
      assessment.source.statement,
      `${A.servings}${A.view.servingsEstimated ? " (anslag)" : A.view.servingsRange ? " (av intervall)" : ""}`,
      number(A.kcal * A.servings),
      number(A.kcal),
      number(grams / A.servings),
      cookedGrams
        ? `${number(cookedGrams.low / A.servings)}–${number(cookedGrams.high / A.servings)}`
        : "ukjent",
      number((100 * A.kcal * A.servings) / grams),
      number(protein / A.servings),
      number(A.nok),
      mealLabel(assessment.primaryMeal),
      MEAL_PARTS[assessment.mealPart],
    ];
  }),
)}

## Funn og anbefaling

${table(
  [
    "Rett",
    "Funn",
    "Spises med",
    "Usikkerhet",
    "Forslag (rimelig spenn)",
    "Begrunnelse",
    "Oppfølging",
  ],
  dishes.map(({ title, assessment: { findings, eatenWith, uncertainty, modelE, followUp } }) => [
    title,
    findings.map(({ category, text }) => `**${category}** ${text}`).join("<br>"),
    eatenWith.map(({ name, inSource }) => `${name}${inSource ? " (kilden)" : ""}`).join(", ") ||
      "–",
    uncertainty,
    `${modelE.servings} (${modelE.low}–${modelE.high})`,
    [modelE.reason, modelE.exception].filter(Boolean).join(" Unntak: "),
    followUp,
  ]),
)}

## Rettelser av dokumenterte feil (modell B)

${table(
  ["Rett", "Felt", "Nå", "Riktig", "Sikkerhet", "Kilde"],
  dishes.flatMap(({ title, assessment }) =>
    assessment.corrections.map(({ field, old, new: value, certainty, source }) => [
      title,
      field,
      old,
      value,
      certainty,
      source,
    ]),
  ),
)}
`;
}
