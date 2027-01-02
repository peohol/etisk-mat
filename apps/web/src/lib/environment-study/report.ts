import { environmentMappings, ENVIRONMENT_SUBSCORE_WEIGHTS } from "@etisk-mat/scoring";
import type { StudyBasis, StudyDish } from "./basis";
import { appDishes, levelCounts, type AppDish } from "./consequences";
import type { AgribalyseRows, NorwegianClimate, PooreNemecekSpread } from "./files";
import { BASES, SUBSCORE_LABELS, amountsOf, median, type EnvironmentResult } from "./model";
import { referencesOf } from "./references";
import {
  CHANGES,
  atLimits,
  brokenOrders,
  changeEffects,
  createStudy,
  dishScore,
  distribution,
  indicatorInfluence,
  largestSmallChange,
  menuFit,
  missingShare,
  overturnedPairs,
  rankCorrelation,
  SAME_EVERY_DAY,
  swapEffects,
  type Change,
  type Method,
  type SameEveryDay,
  type Study,
} from "./simulate";
import {
  CORRECTED,
  dataVariants,
  NORWEGIAN_CLIMATE,
  withCannedPulses,
  type DataVariant,
} from "./variants";

/* Rapporten fra simuleringene, i Markdown. Skrives av `pnpm miljo:utred simuler`. */

const number = (value: number, digits = 1) => {
  const shown = value.toLocaleString("nb-NO", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return /^[−-]0(,0+)?$/.test(shown) ? shown.slice(1) : shown;
};
const signed = (value: number) => {
  const shown = number(value);
  return value > 0 && !/^0,0$/.test(shown) ? `+${shown}` : shown;
};
const percent = (share: number) => `${number(share * 100, 0)} %`;
const table = (head: readonly string[], rows: readonly (readonly (string | number)[])[]) =>
  [head, head.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");
const mean = (values: readonly number[]) =>
  values.reduce((total, value) => total + value, 0) / values.length;

interface Named {
  name: string;
  method: Method;
}

const TODAY = "A, dagens omregning";
const PROPOSAL = "Forslaget (halvt vekt, halvt energi)";

/** Alle metodene som sammenlignes, med samme omregning innen hver gruppe. */
const methodsOf = (study: Study): Named[] => [
  ...BASES.map((basis) => ({
    name: basis === "A" ? TODAY : `${basis}, dagens omregning`,
    method: study.method(basis),
  })),
  ...BASES.map((basis) => ({ name: `${basis}, ny omregning`, method: study.method(basis, "T2") })),
  { name: "Forslaget, 75 % vekt", method: study.proposal({ weightShare: 0.75 }) },
  { name: PROPOSAL, method: study.proposal() },
  { name: "Forslaget, 25 % vekt", method: study.proposal({ weightShare: 0.25 }) },
];

const pointsOf = (study: Study, change: Change, method: Method, dishes?: readonly StudyDish[]) =>
  changeEffects(study, change, method, dishes).map(({ points }) => points);
const range = (values: readonly number[]) => {
  const [low, high] = [signed(Math.min(...values)), signed(Math.max(...values))];
  return low === high ? low : `${low} til ${high}`;
};

function requirements(study: Study, methods: readonly Named[]): string {
  const soups = study.all.filter(({ group }) => /suppe|gryte/.test(group));
  return table(
    [
      "Metode",
      "1 Mer vann",
      "2 Koker inn",
      "3 Dobbel",
      "4 Flere porsjoner",
      "5 Kraft for vann",
      "7 Halvert ost",
      "8 Snudde par",
      "9–10 Brutt rekkefølge",
      "11 Verste utslag av 10 %",
    ],
    methods.map(({ name, method }) => {
      const { overturned, pairs } = overturnedPairs(study, method);
      const small = largestSmallChange(study, method);
      const broken = brokenOrders(study, method);
      return [
        name,
        range(pointsOf(study, "vann", method)),
        range(pointsOf(study, "fordamping", method)),
        range(pointsOf(study, "dobbel", method)),
        range(pointsOf(study, "porsjoner", method)),
        range(pointsOf(study, "kraft", method, soups)),
        range(swapEffects(study, method).halfCheese.map(({ points }) => points)),
        `${overturned} av ${pairs}`,
        broken.length === 0
          ? "ingen"
          : broken.map(({ better, worse }) => `${better.title} bak ${worse.title}`).join("; "),
        `${signed(small.points)} (${small.dish.title})`,
      ];
    }),
  );
}

const ADDITIONS = ["olje", "sukker", "myeOlje", "myeSukker", "potet", "ost", "storfe"] as const;

function additions(study: Study, methods: readonly Named[]): string {
  const mains = study.all.filter(({ mainDish }) => mainDish);
  return table(
    ["Metode", ...ADDITIONS.map((change) => CHANGES[change].label)],
    methods.map(({ name, method }) => [
      name,
      ...ADDITIONS.map((change) => {
        const points = pointsOf(study, change, method, mains);
        return `${signed(median(points))} (${range(points)}; ${points.filter((value) => value > 5).length})`;
      }),
    ]),
  );
}

function rankings(study: Study, methods: readonly Named[]): string {
  const before = study.dishes.map((dish) => dishScore(methods[0]!.method, dish).value);
  const amounts = study.dishes.map((dish) => amountsOf(dish, study.ingredients));
  const energy = amounts.map(({ megacalories, rawKg }) => megacalories / rawKg);
  const water = amounts.map(({ cookedKg, rawKg }) => cookedKg / rawKg);
  return table(
    [
      "Metode",
      "P10",
      "P25",
      "Median",
      "P75",
      "P90",
      "Lavest–høyest",
      "Samme rekkefølge som i dag",
      "Følger energitetthet",
      "Følger tilsatt vann",
    ],
    methods.map(({ name, method }) => {
      const values = study.dishes.map((dish) => dishScore(method, dish).value);
      const { p10, p25, p50, p75, p90, min, max } = distribution(values);
      return [
        name,
        ...[p10, p25, p50, p75, p90].map((value) => number(value, 0)),
        `${number(min, 0)}–${number(max, 0)}`,
        ...[before, energy, water].map((other) => number(rankCorrelation(values, other), 2)),
      ];
    }),
  );
}

function groupTable(study: Study, methods: readonly Named[]): string {
  const references = study.all.slice(study.dishes.length);
  const groups = [...new Set(references.map(({ group }) => group))];
  return table(
    ["Gruppe", ...methods.map(({ name }) => name)],
    groups.map((group) => [
      group,
      ...methods.map(({ method }) =>
        number(
          mean(
            references
              .filter((dish) => dish.group === group)
              .map((dish) => dishScore(method, dish).value),
          ),
          0,
        ),
      ),
    ]),
  );
}

function movers(study: Study, from: Method, to: Method): string {
  const rows = study.all
    .map((dish) => {
      const [before, after] = [dishScore(from, dish).value, dishScore(to, dish).value];
      return { dish, before, after, points: after - before };
    })
    .sort((a, b) => b.points - a.points);
  return table(
    ["Rett", "A", "Forslaget", "Endring"],
    [...rows.slice(0, 10), ...rows.slice(-10)].map(({ dish, before, after, points }) => [
      dish.title,
      number(before, 0),
      number(after, 0),
      signed(points),
    ]),
  );
}

function calibration(study: Study, named: readonly Named[]): string {
  return named
    .map(({ name, method }) => {
      const results: EnvironmentResult[] = study.dishes.map((dish) => dishScore(method, dish));
      const influence = indicatorInfluence(results);
      const weights = Object.values(ENVIRONMENT_SUBSCORE_WEIGHTS).reduce((a, b) => a + b, 0);
      return `**${name}**\n\n${table(
        [
          "Delskår",
          "P10",
          "Median",
          "P90",
          "På 0",
          "På 100",
          "Vedtatt vekt",
          "Del av forskjellene",
        ],
        atLimits(results).map(({ key, p10, p50, p90, floor, ceiling }) => [
          SUBSCORE_LABELS[key],
          ...[p10, p50, p90].map((value) => number(value, 0)),
          percent(floor),
          percent(ceiling),
          percent(ENVIRONMENT_SUBSCORE_WEIGHTS[key] / weights),
          percent(influence[key]),
        ]),
      )}`;
    })
    .join("\n\n");
}

function worldAverage(study: Study, spread: PooreNemecekSpread): string {
  const units = [
    ["kg_co2e", "Klimagasser, kg CO₂e"],
    ["m2_land", "Areal, m²"],
    ["l_water_scarcity", "Vann, knapphetsvektet, L-ekv."],
    ["g_so2e", "Forsuring, g SO₂e"],
    ["g_po4e", "Overgjødsling, g PO₄e"],
  ] as const;
  const products = Object.values(spread.products);
  return table(
    ["Per kg", "Gjennomsnittsmat i verden", "Poeng i dag", "Varegrupper på 0 i dag"],
    units.map(([unit, label]) => [
      label,
      number(study.references.perKg[unit], study.references.perKg[unit] > 100 ? 0 : 1),
      number(environmentMappings[unit](study.references.perKg[unit]).value, 0),
      `${products.filter((product) => environmentMappings[unit](product[unit]!.mean).value <= 0).length} av ${products.length}`,
    ]),
  );
}

function dataTable(basis: StudyBasis, study: Study, variants: readonly DataVariant[]): string {
  const rows = variants.map(({ label, basis: other, worldBurden }) => {
    const changedStudy = createStudy(other, [], study.references);
    const compare = (from: Method, to: Method) => {
      const before = basis.dishes.map((dish) => dishScore(from, dish).value);
      const after = basis.dishes.map((dish) => dishScore(to, dish).value);
      const points = after.map((value, i) => value - before[i]!);
      const most = points.reduce(
        (best, value, i) => (Math.abs(value) > Math.abs(points[best]!) ? i : best),
        0,
      );
      return [
        `${signed(median(points))} (${range(points)})`,
        number(rankCorrelation(before, after), 2),
        basis.dishes[most]!.title,
      ];
    };
    const [points, rank] = compare(study.method("A"), changedStudy.method("A"));
    return [
      label,
      points!,
      rank!,
      ...compare(study.proposal(), changedStudy.proposal({ worldBurden })),
    ];
  });
  return table(
    [
      "Data",
      "I dag: endring, median (spenn)",
      "Rekkefølge",
      "Forslaget: endring, median (spenn)",
      "Rekkefølge",
      "Endres mest",
    ],
    rows,
  );
}

/** Endringen i poeng for hver rett med belgvekster, når de er hermetiske i stedet for tørre. */
function cannedPoints(study: Study, method: (study: Study) => Method): number[] {
  const { basis, pairs } = withCannedPulses(study.basis, study.all);
  const canned = method(createStudy(basis, [], study.references));
  return pairs.map(
    ({ dish, canned: same }) =>
      dishScore(canned, same).value - dishScore(method(study), dish).value,
  );
}

interface Contender {
  name: string;
  method: (study: Study) => Method;
}
const KILO: Contender = { name: "Kilo, ny omregning", method: (study) => study.method("A", "T2") };
const AMOUNT: Contender = { name: "Mengde mat", method: (study) => study.proposal() };
const CONTENDERS = [KILO, AMOUNT];

/** Brudd på kravene i planen for de to metodene valget står mellom, med dagens og med rettede data. */
function breaches(today: Study, corrected: Study): string {
  const columns = [
    { data: "dagens data", study: today },
    { data: "rettede data", study: corrected },
  ].flatMap(({ data, study }) =>
    CONTENDERS.map(({ name, method }) => ({ name: `${name}, ${data}`, study, method })),
  );
  const over = (points: readonly number[], limit: number) =>
    `${points.filter((value) => value > limit).length} av ${points.length} (${signed(Math.max(...points))})`;
  const mains = (study: Study) => study.all.filter(({ mainDish }) => mainDish);
  const soups = (study: Study) => study.all.filter(({ group }) => /suppe|gryte/.test(group));
  type Column = (typeof columns)[number];
  const change =
    (key: Change, limit: number, dishes: (study: Study) => readonly StudyDish[] = mains) =>
    ({ study, method }: Column) =>
      over(pointsOf(study, key, method(study), dishes(study)), limit);
  const rows: [string, string, (column: Column) => string][] = [
    ["5 Kraft i stedet for vann, supper og gryter", "2", change("kraft", 2, soups)],
    ["6 30 g olje mer til fire", "2", change("olje", 2)],
    ["6 50 g sukker mer til fire", "2", change("sukker", 2)],
    [
      "8 Snudde par",
      "0",
      ({ study, method }) => {
        const { overturned, pairs } = overturnedPairs(study, method(study));
        return `${overturned} av ${pairs}`;
      },
    ],
    [
      "9–10 Brutt rekkefølge",
      "0",
      ({ study, method }) => String(brokenOrders(study, method(study)).length),
    ],
    [
      "11 Verste utslag av 10 % mer av én vare",
      "3",
      ({ study, method }) => number(Math.abs(largestSmallChange(study, method(study)).points)),
    ],
    ["20 g olje mer per person", "5", change("myeOlje", 5)],
    ["50 g sukker mer per person", "5", change("myeSukker", 5)],
    ["200 g potet mer per person", "5", change("potet", 5)],
    [
      "Hermetiske i stedet for tørre belgvekster",
      "5",
      ({ study, method }) => over(cannedPoints(study, method), 5),
    ],
  ];
  return table(
    ["Krav", "Grense", ...columns.map(({ name }) => name)],
    rows.map(([name, limit, of]) => [name, limit, ...columns.map(of)]),
  );
}

/** Ukene igjen, med ulike valg av hva som er likt hver kveld. */
function weeksTable(today: Study, corrected: Study): string {
  const keys = Object.keys(SAME_EVERY_DAY) as SameEveryDay[];
  const rows = [
    { data: "dagens data", study: today },
    { data: "rettede data", study: corrected },
  ].flatMap(({ data, study }) => {
    const { fits, bestSaving } = menuFit(
      study,
      CONTENDERS.map(({ method }) => method(study)),
    );
    return [
      ...CONTENDERS.map(({ name }, i) => [
        `${name}, ${data}`,
        ...keys.map((key) => {
          const { rank, saving } = fits[i]![key];
          return `${number(rank, 2)} / ${percent(saving)}`;
        }),
      ]),
      [`Best mulig, ${data}`, ...keys.map((key) => `1,00 / ${percent(bestSaving[key])}`)],
    ];
  });
  return table(["Metode", ...Object.values(SAME_EVERY_DAY)], rows);
}

/** Så mye av vekten kan mangle tall før delskåren er usikker. */
const MUCH_MISSING = 0.15;

function gaps(today: Study, corrected: Study): string {
  const units = [
    ["m2_land", "Areal"],
    ["l_water_scarcity", "Vann"],
    ["g_so2e", "Forsuring"],
    ["g_po4e", "Overgjødsling"],
    ["ctue_ecotox", "Giftstoffer"],
    ["biodiversity_risk", "Avskoging"],
  ] as const;
  const cell = ({ dishes, ingredients }: Study, unit: (typeof units)[number][0]) => {
    const missing = dishes
      .map((dish) => ({ dish, share: missingShare(dish, ingredients, unit) }))
      .filter(({ share }) => share > MUCH_MISSING)
      .sort((a, b) => b.share - a.share);
    const worst = missing.slice(0, 3).map(({ dish, share }) => `${dish.title} ${percent(share)}`);
    return `${missing.length} av ${dishes.length}${worst.length ? ` (${worst.join(", ")})` : ""}`;
  };
  return table(
    ["Del", "Dagens data", "Rettede data"],
    units.map(([unit, label]) => [label, cell(today, unit), cell(corrected, unit)]),
  );
}

/** Samme mat med hermetiske i stedet for tørre belgvekster. Skåren burde vært lik. */
function pulseTable(study: Study): string {
  const rows: Contender[] = [
    { name: TODAY, method: (own) => own.method("A") },
    { name: "A, ny omregning", method: KILO.method },
    ...[0.75, 0.5, 0.25, 0].map((weightShare) => ({
      name: `Forslaget, ${percent(weightShare)} vekt`,
      method: (own: Study) => own.proposal({ weightShare }),
    })),
  ];
  const all = rows.map(({ name, method }) => ({ name, points: cannedPoints(study, method) }));
  return table(
    ["Metode", "Median", "Spenn", `Over 5 poeng, av ${all[0]!.points.length}`],
    all.map(({ name, points }) => [
      name,
      signed(median(points)),
      range(points),
      points.filter((value) => value > 5).length,
    ]),
  );
}

const TOP = 10;

/** Rettene der de norske overslagene betyr mest, med dagens metode og med forslaget. */
function norwegianDishes(study: Study, norwegian: DataVariant): string {
  const other = createStudy(norwegian.basis, [], study.references);
  const methods = [study.method("A"), other.method("A"), study.proposal(), other.proposal()];
  return table(
    ["Rett", "I dag", "I dag, norske tall", "Forslaget", "Forslaget, norske tall"],
    study.basis.dishes
      .map((dish) => ({
        title: dish.title,
        scores: methods.map((method) => dishScore(method, dish).value),
      }))
      .sort((a, b) => b.scores[1]! - b.scores[0]! - (a.scores[1]! - a.scores[0]!))
      .slice(0, TOP)
      .map(({ title, scores }) => [title, ...scores.map((value) => number(value, 0))]),
  );
}

function consequences(study: Study, before: Named, after: readonly Named[]): string {
  const named = [before, ...after].map(({ name, method }) => ({
    name,
    dishes: appDishes(study.dishes, study.mealOf, method),
  }));
  const top = (dishes: readonly AppDish[], of: (dish: AppDish) => number | null) =>
    dishes
      .filter((item) => item.dish.mainDish && item.dish.onSite && of(item) !== null)
      .sort((a, b) => of(b)! - of(a)!)
      .slice(0, TOP)
      .map(({ dish }) => dish.title);
  const levels = (values: readonly number[]) =>
    levelCounts(values)
      .map(({ count }) => count)
      .join(" / ");
  const first = named[0]!.dishes;
  const shared = (dishes: readonly AppDish[], of: (dish: AppDish) => number | null) => {
    const own = new Set(top(first, of));
    return `${top(dishes, of).filter((title) => own.has(title)).length} av ${TOP}`;
  };
  const changeOf = (dishes: readonly AppDish[]) =>
    dishes.map(({ environment }, i) => environment - first[i]!.environment);
  const mainDishes = named.map(({ dishes }) =>
    dishes.filter(({ dish }) => dish.mainDish && dish.onSite),
  );
  const moved = (index: number, of: (dish: AppDish) => number | null) => {
    const ranked = mainDishes[0]!.filter((item) => of(item) !== null);
    const changed = mainDishes[index]!.filter((item, i) => of(item) !== of(mainDishes[0]![i]!));
    return `${changed.length} av ${ranked.length}`;
  };
  const summary = table(
    [
      "Metode",
      "Miljø: lav / middels / god",
      "Typisk endring i miljø",
      "Miljø, endring",
      "Over 5 poeng",
      "Etikk: lav / middels / god",
      "Etikk, endring",
      "Etikk, samme rekkefølge",
      "Miljø under 15",
      "Like topp ti, «Mest for pengene»",
      "Ny verdi i menyforslag",
      "Ny verdi i menyforslag, miljø først",
    ],
    named.map(({ name, dishes }, index) => [
      name,
      levels(dishes.map(({ environment }) => environment)),
      number(median(changeOf(dishes).map(Math.abs))),
      range(changeOf(dishes)),
      `${changeOf(dishes).filter((value) => Math.abs(value) > 5).length} av ${dishes.length}`,
      levels(dishes.map(({ ethics }) => ethics)),
      range(dishes.map(({ ethics }, i) => ethics - first[i]!.ethics)),
      number(
        rankCorrelation(
          dishes.map(({ ethics }) => ethics),
          first.map(({ ethics }) => ethics),
        ),
        2,
      ),
      dishes.filter(({ environment }) => environment < 15).length,
      shared(dishes, ({ value }) => value),
      moved(index, ({ menu }) => menu),
      moved(index, ({ menuEnvironmentFirst }) => menuEnvironmentFirst),
    ]),
  );
  const lists = (title: string, of: (dish: AppDish) => number | null) => {
    const columns = named.map(({ dishes }) => top(dishes, of));
    return `**${title}**\n\n${table(
      ["Plass", ...named.map(({ name }) => name)],
      Array.from({ length: TOP }, (_, i) => [i + 1, ...columns.map((column) => column[i]!)]),
    )}`;
  };
  const menuChanges = table(
    ["Rett", ...named.map(({ name }) => name)],
    mainDishes[0]!.flatMap(({ dish }, i) => {
      const values = mainDishes.map((dishes) => dishes[i]!.menuEnvironmentFirst);
      return values.some((value) => value !== values[0])
        ? [[dish.title, ...values.map((value) => value ?? "–")]]
        : [];
    }),
  );
  return [
    summary,
    lists("Ti øverste hovedretter, «Mest for pengene»", ({ value }) => value),
    `**Hovedretter som får ny verdi i menyforslagene når miljø settes først**\n\nRegnet med appens egen regel, der pris teller 20 % og verdien går i trinn på 5. Retter uten pris eller med en foreløpig skår får ingen verdi.\n\n${menuChanges}`,
  ].join("\n\n");
}

export function studyReport(
  basis: StudyBasis,
  referenceDishes: readonly StudyDish[],
  spread: PooreNemecekSpread,
  agribalyse: AgribalyseRows,
  norwegian: NorwegianClimate,
): string {
  const study = createStudy(basis, referenceDishes, referencesOf(basis, spread));
  const methods = methodsOf(study);
  const [current, calibrated, proposal] = [
    methods[0]!,
    { name: "A, ny omregning", method: study.method("A", "T2") },
    { name: PROPOSAL, method: study.proposal() },
  ];
  const shortlist = methods.filter(
    ({ name }) => name === TODAY || name.endsWith("ny omregning") || name.startsWith("Forslaget"),
  );
  const menus = menuFit(
    study,
    methods.map(({ method }) => method),
  );
  const deviation = Math.max(
    ...[...basis.dishes, ...basis.meals].map((dish) =>
      Math.abs(current.method.score(dish).value - dish.app!.environment!.value),
    ),
  );
  const variants = dataVariants(basis, spread, agribalyse, norwegian);
  const variant = (name: string) => variants.find(({ label }) => label === name)!;
  const corrected = createStudy(variant(CORRECTED).basis, referenceDishes, study.references);
  const correctedMethods = CONTENDERS.map(({ name, method }) => ({
    name: `${name}, rettede data`,
    method: method(corrected),
  }));
  return `${[
    "# Simulering av miljøskåren",
    `Laget av \`pnpm miljo:utred simuler\`, ikke rediger for hånd. Grunnlag: ${basis.dishes.length} retter og ${basis.meals.length} måltider frosset ${basis.frozenAt} (commit \`${basis.commit}\`), og ${referenceDishes.length} referanseretter. Planen og kravene står i [plan.md](plan.md), tolkningen i [README.md](README.md).`,
    `Kontroll: modellen gir appens egen miljøskår for alle rettene og måltidene. Største avvik er ${number(deviation, 4)} poeng.`,
    "**Dagens omregning** er appens kurver. **Ny omregning** er 100 / (1 + belastning mot verdens gjennomsnittlige kosthold), så 50 poeng er «som gjennomsnittet». A er kg råvarer, B kg ferdig mat, C energi, D porsjon, E helt måltid, F1 vekt og energi, F2 næringsindeks. I A–F2 er mengden satt slik at medianen av hovedrettene er lik, for å kunne sammenligne. **Forslaget** er Kunnskaps: mengden måles mot en dags mat i verden, og oppskriftene våre påvirker ikke målestokken.",
    "## Kravene",
    "Tallene er endring i poeng for alle rettene. Krav 1–4 skal være 0. Krav 5 gjelder supper og gryter og skal være høyst 2. Krav 7 skal være over 0. Snudde par er retter med minst 30 % lavere belastning både per kg og per kcal som likevel får dårligst skår.",
    requirements(study, methods),
    "## Hva tillegg gjør med hovedretter",
    `Median endring, spennet, og antall av ${study.all.filter(({ mainDish }) => mainDish).length} hovedretter som får mer enn 5 poeng.`,
    additions(study, shortlist),
    "### Hermetiske belgvekster i stedet for tørre",
    "Samme linser eller bønner og samme belastning, men 2,5 ganger så høy vekt. Endringen burde vært 0.",
    pulseTable(study),
    "## Menyer over tid",
    `2 000 tilfeldige uker med sju av ${menus.dinners} middager. Hver kveld har lik energi i alle kolonnene unntatt den tredje. Tallet er rangkorrelasjonen mellom snittet av skårene og ukens samlede belastning per person (1 = skårene rangerer ukene helt riktig). Lik næring er de ${menus.similarWeeks} ukene innen 10 % av medianen for protein og fiber. Metoder med energi i nevneren (C, F1, forslaget) har en fordel når energien er lik, se neste tabell. Siste kolonne er hvor mye lavere belastning enn snittet tidelen av ukene med best skår har. Det beste mulige er ${percent(menus.bestSaving.energy)}.`,
    table(
      [
        "Metode",
        "Lik energi",
        "Også lik næring",
        "Porsjonene som de står",
        "Spart med de beste ukene",
      ],
      methods.map(({ name }, i) => {
        const fit = menus.fits[i]!;
        return [
          name,
          ...[fit.energy.rank, fit.equalNutrition, fit.asWritten.rank].map((v) => number(v, 2)),
          percent(fit.energy.saving),
        ];
      }),
    ),
    "### Hva som er likt hver kveld",
    "Resultatet avhenger av om folk spiser like mye energi, like stor porsjon eller like mye vekt. Hver rute viser rangkorrelasjon / spart belastning med de beste ukene. Rettede data er vann bare fra Poore & Nemecek, kraft som vann og riktige tall for hermetiske belgvekster.",
    weeksTable(study, corrected),
    "## Kravene for kilo og mengde mat",
    "Antall brudd på grensen i planen, og det høyeste utslaget. Krav 1–4 holder for begge. Supper og gryter for kraft, hovedretter for tilleggene.",
    breaches(study, corrected),
    "## Fordeling og rekkefølge",
    "Rettene i databasen. De tre siste kolonnene er rangkorrelasjoner. En metode som følger energitetthet, løfter tørr og fet mat. En som følger tilsatt vann, løfter suppe.",
    rankings(study, methods),
    "## Typer retter",
    "Snittet av miljøskåren i hver gruppe av referanseretter.",
    groupTable(study, shortlist),
    "## Retter som endres mest",
    "Fra appen i dag til forslaget med rettede data. Ti opp og ti ned.",
    movers(study, current.method, AMOUNT.method(corrected)),
    "## Omregningen til poeng",
    "«Del av forskjellene» er hvor mye av forskjellene i miljøskår mellom rettene hver delskår står for. Den bør ligne den vedtatte vekten.",
    worldAverage(study, spread),
    calibration(study, [
      current,
      { name: "A, fra beste til verste tidel av varegruppene", method: study.method("A", "T1") },
      calibrated,
      proposal,
    ]),
    "## Dataene",
    "Samme oppskrifter og metode, men andre miljødata. Endringen er mot dagens data.",
    dataTable(basis, study, variants),
    "### Retter som mangler tall",
    "Retter der en del mangler for over 15 % av vekten. Å bruke én vannkilde gir flere hull for vann.",
    gaps(study, corrected),
    "### Norske klimatall",
    "Kunnskaps overslag for melk, ost, egg, kjøtt og laks ([norske-data.md](norske-data.md)). De er ikke kontrollert mot originalene. Rettene der de betyr mest:",
    norwegianDishes(study, variant(NORWEGIAN_CLIMATE)),
    "## Følger for resten av appen",
    "Hovedretter regnes med tilbehør, som i appen. Helse, dyrevelferd, pris, vekter og nivågrenser er som i dag. Retter som mangler en skår, er ikke med. De nye metodene er regnet med rettede data, fordi dataene rettes samtidig.",
    consequences(study, current, correctedMethods),
    "## Alle rettene",
    table(
      [
        "Rett",
        ...[current, calibrated, proposal].map(({ name }) => name),
        "B",
        "C",
        "D",
        "E",
        "F2",
      ],
      study.all.map((dish) => [
        dish.title,
        ...[
          current.method,
          calibrated.method,
          proposal.method,
          ...(["B", "C", "D", "E", "F2"] as const).map((key) => study.method(key, "T2")),
        ].map((method) => number(dishScore(method, dish).value, 0)),
      ]),
    ),
  ].join("\n\n")}\n`;
}
