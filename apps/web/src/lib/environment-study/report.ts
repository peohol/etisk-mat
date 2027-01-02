import { environmentMappings, ENVIRONMENT_SUBSCORE_WEIGHTS } from "@etisk-mat/scoring";
import type { StudyBasis, StudyDish } from "./basis";
import { appDishes, levelCounts, type AppDish } from "./consequences";
import type { AgribalyseRows, PooreNemecekSpread } from "./files";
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
  overturnedPairs,
  rankCorrelation,
  swapEffects,
  type Change,
  type Method,
  type Study,
} from "./simulate";
import { dataVariants, withCannedPulses } from "./variants";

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

function dataTable(
  basis: StudyBasis,
  study: Study,
  spread: PooreNemecekSpread,
  agribalyse: AgribalyseRows,
): string {
  const rows = dataVariants(basis, spread, agribalyse).map(
    ({ label, basis: other, worldBurden }) => {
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
    },
  );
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

/** Samme mat med hermetiske i stedet for tørre belgvekster. Skåren burde vært lik. */
function pulseTable(study: Study): string {
  const { basis, pairs } = withCannedPulses(study.basis, study.all);
  const canned = createStudy(basis, [], study.references);
  const rows: [string, Method, Method][] = [
    [TODAY, study.method("A"), canned.method("A")],
    ["A, ny omregning", study.method("A", "T2"), canned.method("A", "T2")],
    ...([0.75, 0.5, 0.25, 0] as const).map((weightShare): [string, Method, Method] => [
      `Forslaget, ${percent(weightShare)} vekt`,
      study.proposal({ weightShare }),
      canned.proposal({ weightShare }),
    ]),
  ];
  return table(
    ["Metode", "Median", "Spenn", `Over 5 poeng, av ${pairs.length}`],
    rows.map(([name, before, after]) => {
      const points = pairs.map(
        ({ dish, canned: same }) => dishScore(after, same).value - dishScore(before, dish).value,
      );
      return [
        name,
        signed(median(points)),
        range(points),
        points.filter((value) => value > 5).length,
      ];
    }),
  );
}

const TOP = 10;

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
  const summary = table(
    [
      "Metode",
      "Miljø: lav / middels / god",
      "Etikk: lav / middels / god",
      "Etikk, endring",
      "Etikk, samme rekkefølge",
      "Miljø under 15",
      "Like topp ti, «Mest for pengene»",
      "Like topp ti, miljø først",
    ],
    named.map(({ name, dishes }) => [
      name,
      levels(dishes.map(({ environment }) => environment)),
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
      shared(dishes, ({ environmentFirst }) => environmentFirst),
    ]),
  );
  const lists = (title: string, of: (dish: AppDish) => number | null) => {
    const columns = named.map(({ dishes }) => top(dishes, of));
    return `**${title}**\n\n${table(
      ["Plass", ...named.map(({ name }) => name)],
      Array.from({ length: TOP }, (_, i) => [i + 1, ...columns.map((column) => column[i]!)]),
    )}`;
  };
  return [
    summary,
    lists("Ti øverste hovedretter, «Mest for pengene»", ({ value }) => value),
    lists("Ti øverste hovedretter når miljø settes først", (item) => item.environmentFirst),
  ].join("\n\n");
}

export function studyReport(
  basis: StudyBasis,
  referenceDishes: readonly StudyDish[],
  spread: PooreNemecekSpread,
  agribalyse: AgribalyseRows,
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
    `2 000 tilfeldige uker med sju av ${menus.dinners} middager. Tallet er rangkorrelasjonen mellom snittet av skårene og ukens samlede belastning per person (1 = skårene rangerer ukene helt riktig). Lik næring er de ${menus.similarWeeks} ukene innen 10 % av medianen for protein og fiber. C har en fordel når energien er lik. Siste kolonne er hvor mye lavere belastning enn snittet tidelen av ukene med best skår har. Det beste mulige er ${percent(menus.bestSaving)}.`,
    table(
      [
        "Metode",
        "600 kcal hver kveld",
        "Også lik næring",
        "Porsjonene som de står",
        "Spart med de beste ukene",
      ],
      methods.map(({ name }, i) => {
        const fit = menus.fits[i]!;
        return [
          name,
          ...[fit.equalEnergy, fit.equalNutrition, fit.asWritten].map((v) => number(v, 2)),
          percent(fit.saving),
        ];
      }),
    ),
    "## Fordeling og rekkefølge",
    "Rettene i databasen. De tre siste kolonnene er rangkorrelasjoner. En metode som følger energitetthet, løfter tørr og fet mat. En som følger tilsatt vann, løfter suppe.",
    rankings(study, methods),
    "## Typer retter",
    "Snittet av miljøskåren i hver gruppe av referanseretter.",
    groupTable(study, shortlist),
    "## Retter som endres mest",
    "Fra dagens metode til forslaget. Ti opp og ti ned.",
    movers(study, current.method, proposal.method),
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
    dataTable(basis, study, spread, agribalyse),
    "## Følger for resten av appen",
    "Hovedretter regnes med tilbehør, som i appen. Helse, dyrevelferd, pris, vekter og nivågrenser er som i dag. Retter som mangler en skår, er ikke med.",
    consequences(study, current, [calibrated, proposal]),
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
