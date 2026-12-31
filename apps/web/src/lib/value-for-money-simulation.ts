import { recipeCategoryGroups, type RecipeCategories, type RecipeDiet } from "@etisk-mat/domain";
import {
  VALUE_FOR_MONEY_PARAMETERS,
  priceScore,
  valueForMoney,
  type ValueForMoneyParameters,
} from "@etisk-mat/scoring";

/* Simuleringen bak parameterne i «Mest for pengene» (docs/scoring/value-for-money-1.0.0.md). Ren logikk uten tilfeldige
   tall, så samme grunnlag alltid gir samme rapport. Skriptet `pnpm verdi:simuler` skriver rapporten. */

export interface SimulatedRecipe {
  title: string;
  /** Kr per porsjon, ikke avrundet, og endene av prisspennet. */
  nok: number;
  nokLow: number;
  nokHigh: number;
  ethics: number;
  /** Etikkskårens sikkerhet i [0, 1]. */
  confidence: number;
  health: number;
  kcal: number | null;
  diet: RecipeDiet | null;
  /** Kilden oppgir ikke ett bestemt antall porsjoner. */
  servingsUncertain: boolean;
  categories?: RecipeCategories;
}

/** Peders første forslag, som simuleringen sammenligner med. */
export const PROPOSED: ValueForMoneyParameters = {
  ethicsWeight: 0.75,
  midpointNok: 30,
  steepness: 2,
};

const WEIGHTS = [0.6, 0.7, 0.75, 0.8, 0.85, 0.9];
const MIDPOINTS = [20, 25, 30, 35, 40, 50];
const STEEPNESS = [1, 1.5, 2, 3];
const TOP = 10;
/** Prisdoblingene byttekursen vises for (kr). */
const DOUBLINGS = [5, 10, 20, 40];
/** Så mye bedre etikk er en tydelig forskjell, også med usikre skårer. */
const CLEAR_ETHICS_GAP = 15;
/** Egne midtpunkt til kontrollvarianten: hovedretter og alt annet. */
const ROLE_MIDPOINTS = { main: 40, other: 15 };

type Metric<T = SimulatedRecipe> = (recipe: T) => number;
export type Ranking<T = SimulatedRecipe> = ReadonlyMap<T, number>;

const byValue =
  (parameters: ValueForMoneyParameters, price: Metric = ({ nok }) => nok): Metric =>
  (recipe) =>
    valueForMoney({ ethics: recipe.ethics, nokPerServing: price(recipe) }, parameters) ?? -1;
const per500Kcal: Metric = ({ nok, kcal }) => (kcal ? (nok / kcal) * 500 : Number.NaN);

/** Plass per rett (1 = øverst), i rekkefølge. Like verdier ordnes etter tittel, som i appen. */
export function ranks<T extends { title: string }>(
  recipes: readonly T[],
  metric: Metric<T>,
): Ranking<T> {
  const order = [...recipes].sort(
    (a, b) => metric(b) - metric(a) || a.title.localeCompare(b.title, "nb"),
  );
  return new Map(order.map((recipe, index) => [recipe, index + 1]));
}

/** Spearmans rangkorrelasjon: 1 = samme rekkefølge, 0 = ingen sammenheng. */
export function rankCorrelation<T>(a: Ranking<T>, b: Ranking<T>): number {
  const n = a.size;
  const squares = [...a].reduce((sum, [recipe, rank]) => sum + (rank - b.get(recipe)!) ** 2, 0);
  return 1 - (6 * squares) / (n * (n * n - 1));
}

const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;
export function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return sorted.length % 2 === 1
    ? sorted[Math.floor(middle)]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/**
 * Hvor stor del av forskjellene i samlet skår som kommer fra prisen, i [0, 1]. Vektene alene sier det ikke: prisene
 * spriker mye mer enn etikkskårene. Regnet på logaritmen, der de to leddene legges sammen.
 */
export function priceInfluence(
  recipes: readonly SimulatedRecipe[],
  parameters: ValueForMoneyParameters,
): number {
  const price = recipes.map(
    ({ nok }) => (1 - parameters.ethicsWeight) * Math.log(priceScore(nok, parameters)!),
  );
  const total = recipes.map(
    ({ ethics }, i) => parameters.ethicsWeight * Math.log(ethics) + price[i]!,
  );
  const [meanPrice, meanTotal] = [mean(price), mean(total)];
  const covariance = mean(price.map((value, i) => (value - meanPrice) * (total[i]! - meanTotal)));
  return covariance / mean(total.map((value) => (value - meanTotal) ** 2));
}

/** Etikkpoengene en rett med skår 70 må ha ekstra for å stå likt med en like god rett som koster halvparten. */
export function pointsForDoubling(low: number, parameters: ValueForMoneyParameters): number {
  const { ethicsWeight } = parameters;
  const ratio = priceScore(low, parameters)! / priceScore(2 * low, parameters)!;
  return 70 * (ratio ** ((1 - ethicsWeight) / ethicsWeight) - 1);
}

/** Par der den ene har tydelig bedre etikk, men likevel havner lavest, og hvor mange slike par som finnes i alt. */
export function overturnedPairs(rank: Ranking): { overturned: number; pairs: number } {
  const recipes = [...rank.keys()];
  const pairs = recipes.flatMap((better) =>
    recipes
      .filter((worse) => better.ethics - worse.ethics >= CLEAR_ETHICS_GAP)
      .map((worse) => rank.get(better)! > rank.get(worse)!),
  );
  return { overturned: pairs.filter(Boolean).length, pairs: pairs.length };
}

/** Hvor mange plasser rettene flytter seg i snitt og på det meste, og hvor mange av de ti øverste som er de samme. */
function movement(from: Ranking, to: Ranking) {
  const moves = [...from].map(([recipe, rank]) => Math.abs(rank - to.get(recipe)!));
  return {
    average: mean(moves),
    most: Math.max(...moves),
    sameTop: [...from].filter(([recipe, rank]) => rank <= TOP && to.get(recipe)! <= TOP).length,
  };
}

/** Plassene hver rett flytter seg når bare den får en annen pris, som når porsjonstallet er feil. */
function aloneMovement(
  recipes: readonly SimulatedRecipe[],
  parameters: ValueForMoneyParameters,
  changedPrice: Metric,
) {
  const before = ranks(recipes, byValue(parameters));
  const moves = recipes.map((changed) => {
    const after = ranks(
      recipes,
      byValue(parameters, (recipe) => (recipe === changed ? changedPrice(recipe) : recipe.nok)),
    );
    return Math.abs(before.get(changed)! - after.get(changed)!);
  });
  return { average: mean(moves), most: Math.max(...moves) };
}

const number = (value: number, digits = 1) =>
  value.toLocaleString("nb-NO", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const percent = (value: number) => `${Math.round(value * 100)} %`;
const table = (head: readonly string[], rows: readonly (readonly (string | number)[])[]) =>
  [head, head.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");
const rolesOf = ({ categories }: SimulatedRecipe) =>
  recipeCategoryGroups(categories)
    .filter(({ key }) => key === "servingRoles")
    .flatMap(({ categories: own }) => own.map(({ label }) => label));
const isMain = (recipe: SimulatedRecipe) =>
  recipe.categories?.servingRoles.includes("hovedrett") === true;
const kindOf = ({ diet }: SimulatedRecipe) =>
  diet === "vegansk"
    ? "Vegansk"
    : diet === "vegetarisk"
      ? "Vegetarisk"
      : "Kjøtt, fisk eller usikkert";
export const parameterText = ({ ethicsWeight, midpointNok, steepness }: ValueForMoneyParameters) =>
  `${percent(ethicsWeight)}, ${midpointNok} kr, k ${steepness.toLocaleString("nb-NO")}`;

function parameterSection(recipes: readonly SimulatedRecipe[], chosen: Ranking): string {
  const ethics = ranks(recipes, (recipe) => recipe.ethics);
  const cheap = ranks(recipes, (recipe) => -recipe.nok);
  return table(
    [
      "Etikk, P50, k",
      "Prisens del",
      "Samsvar etikk",
      "Samsvar lav pris",
      "Snudde par",
      ...DOUBLINGS.map((low) => `${low}→${2 * low} kr`),
      "Topp ti: median kr",
      "dyreste",
      "median etikk",
      "median helse",
      "felles med valgt",
    ],
    WEIGHTS.flatMap((ethicsWeight) =>
      MIDPOINTS.flatMap((midpointNok) =>
        STEEPNESS.map((steepness) => {
          const parameters = { ethicsWeight, midpointNok, steepness };
          const rank = ranks(recipes, byValue(parameters));
          const top = [...rank.keys()].slice(0, TOP);
          return [
            parameterText(parameters),
            percent(priceInfluence(recipes, parameters)),
            number(rankCorrelation(rank, ethics), 2),
            number(rankCorrelation(rank, cheap), 2),
            overturnedPairs(rank).overturned,
            ...DOUBLINGS.map((low) => number(pointsForDoubling(low, parameters))),
            number(median(top.map(({ nok }) => nok))),
            number(Math.max(...top.map(({ nok }) => nok))),
            number(median(top.map((recipe) => recipe.ethics)), 0),
            number(median(top.map((recipe) => recipe.health)), 0),
            movement(chosen, rank).sameTop,
          ];
        }),
      ),
    ),
  );
}

/** Rapporten i Markdown for et sett parametere. */
export function valueForMoneyReport(
  recipes: readonly SimulatedRecipe[],
  {
    source,
    chosen = VALUE_FOR_MONEY_PARAMETERS,
  }: { source: string; chosen?: ValueForMoneyParameters },
): string {
  const value = ranks(recipes, byValue(chosen));
  const ethics = ranks(recipes, (recipe) => recipe.ethics);
  const mains = recipes.filter(isMain);
  const variants: [string, Ranking][] = [
    ["Mest for pengene", value],
    ["Første forslag", ranks(recipes, byValue(PROPOSED))],
    ["Bare etikk", ethics],
    ["Etikk per krone (før)", ranks(recipes, (recipe) => recipe.ethics / recipe.nok)],
    ["Helse per krone (før)", ranks(recipes, (recipe) => recipe.health / recipe.nok)],
    ["Pris per 500 kcal", ranks(recipes, byValue(chosen, per500Kcal))],
    [
      `P50 ${ROLE_MIDPOINTS.main} kr for hovedretter, ellers ${ROLE_MIDPOINTS.other} kr`,
      ranks(recipes, (recipe) =>
        byValue({
          ...chosen,
          midpointNok: isMain(recipe) ? ROLE_MIDPOINTS.main : ROLE_MIDPOINTS.other,
        })(recipe),
      ),
    ],
  ];
  const { overturned, pairs } = overturnedPairs(value);

  const groupRows = (
    [
      ["Rolle", rolesOf],
      ["Kosthold", (recipe: SimulatedRecipe) => [kindOf(recipe)]],
    ] as const
  ).flatMap(([, groupsOf]) =>
    [...new Set(recipes.flatMap(groupsOf))].sort().map((group) => {
      const own = recipes.filter((recipe) => groupsOf(recipe).includes(group));
      return [
        group,
        own.length,
        number(median(own.map(({ nok }) => nok))),
        number(median(own.flatMap(({ kcal }) => (kcal ? [kcal] : []))), 0),
        ...variants.map(([, rank]) => {
          const lift = mean(own.map((recipe) => ethics.get(recipe)! - rank.get(recipe)!));
          return `${lift > 0 ? "+" : ""}${number(lift)}`;
        }),
      ];
    }),
  );

  const neighbours: [string, Ranking][] = [
    ...[-0.05, 0.05].map((step) => ({
      ...chosen,
      ethicsWeight: Math.round((chosen.ethicsWeight + step) * 100) / 100,
    })),
    ...[-5, 5].map((step) => ({ ...chosen, midpointNok: chosen.midpointNok + step })),
    ...[-0.5, 0.5].map((step) => ({ ...chosen, steepness: chosen.steepness + step })),
  ].map((parameters) => [parameterText(parameters), ranks(recipes, byValue(parameters))]);
  neighbours.push(
    [
      "Alle priser i nedre ende av spennet",
      ranks(
        recipes,
        byValue(chosen, ({ nokLow }) => nokLow),
      ),
    ],
    [
      "Alle priser i øvre ende av spennet",
      ranks(
        recipes,
        byValue(chosen, ({ nokHigh }) => nokHigh),
      ),
    ],
  );
  const alone: [string, Metric][] = [
    ["Prisen i nedre ende av spennet", ({ nokLow }) => nokLow],
    ["Prisen i øvre ende av spennet", ({ nokHigh }) => nokHigh],
    ["Halvt porsjonstall (dobbel pris)", ({ nok }) => nok * 2],
    ["Dobbelt porsjonstall (halv pris)", ({ nok }) => nok / 2],
  ];
  const topTen = (from: readonly SimulatedRecipe[], shown: readonly [string, Ranking][]) =>
    table(
      ["Plass", ...shown.map(([label]) => label)],
      Array.from({ length: Math.min(TOP, from.length) }, (_, i) => [
        i + 1,
        ...shown.map(([, rank]) => [...rank.keys()].filter((r) => from.includes(r))[i]!.title),
      ]),
    );

  return `${[
    "# Simulering av «Mest for pengene»",
    `Laget av \`pnpm verdi:simuler\`, ikke rediger for hånd. Grunnlag: ${source}`,
    `Valgte parametere (etikkvekt, P50, k): **${parameterText(chosen)}**. ${recipes.length} retter, ${mains.length} av dem hovedretter. Prisen avgjør ${percent(priceInfluence(recipes, chosen))} av forskjellene i samlet skår. ${overturned} av ${pairs} par er snudd, det vil si at retten med minst ${CLEAR_ETHICS_GAP} poeng bedre etikk havner lavest.`,
    "## Rettene",
    "Prisen er den ikke avrundede prisen per porsjon som rangeringen bruker. * betyr at porsjonstallet er et anslag eller et intervall.",
    table(
      [
        "Plass",
        "Rett",
        "Rolle",
        "Kr",
        "Prisspenn",
        "kcal",
        "Etikk (sikkerhet)",
        "Helse",
        "Prisskår",
        "Samlet",
        ...variants.slice(1).map(([label]) => label),
      ],
      [...value].map(([recipe, place]) => [
        place,
        `${recipe.title}${recipe.servingsUncertain ? "*" : ""}`,
        rolesOf(recipe).join(", "),
        number(recipe.nok),
        `${number(recipe.nokLow, 0)}–${number(recipe.nokHigh, 0)}`,
        recipe.kcal ?? "ukjent",
        `${number(recipe.ethics)} (${number(recipe.confidence, 2)})`,
        number(recipe.health),
        number(priceScore(recipe.nok, chosen)!),
        number(byValue(chosen)(recipe)),
        ...variants.slice(1).map(([, rank]) => rank.get(recipe)!),
      ]),
    ),
    "## Ti øverste, alle retter",
    topTen(recipes, variants),
    "## Ti øverste, bare hovedretter",
    topTen(mains, variants),
    "## Grupper",
    "Hvor mange plasser rettene i gruppen ligger høyere (+) eller lavere (−) enn ved sortering bare etter etikk, i snitt. En rett kan ha flere roller.",
    table(
      ["Gruppe", "Retter", "Median kr", "Median kcal", ...variants.map(([label]) => label)],
      groupRows,
    ),
    "## Følsomhet",
    "Når alle rettene endres samtidig:",
    table(
      ["Endring", "Plasser i snitt", "Største flytting", "Samme ti øverste"],
      neighbours.map(([label, rank]) => {
        const { average, most, sameTop } = movement(value, rank);
        return [label, number(average), most, sameTop];
      }),
    ),
    "Når bare én rett endres om gangen, og de andre står stille:",
    table(
      ["Endring", "Plasser i snitt", "Største flytting"],
      alone.map(([label, price]) => {
        const { average, most } = aloneMovement(recipes, chosen, price);
        return [label, number(average), most];
      }),
    ),
    "## Alle parameterne",
    `Prisens del er hvor mye av forskjellene i samlet skår som kommer fra prisen. Samsvar er rangkorrelasjon (1 = samme rekkefølge). Snudde par er av ${pairs}. Kolonnene med piler viser hvor mange etikkpoeng en rett på 70 må ha ekstra for å oppveie dobbel pris.`,
    parameterSection(recipes, value),
  ].join("\n\n")}\n`;
}
