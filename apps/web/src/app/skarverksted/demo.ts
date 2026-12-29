import { composeRecipeEthicsV2, ETHICS_RECIPE_V2_EXPONENTS } from "@etisk-mat/scoring";
import type { Score, ScoreDimension } from "@etisk-mat/domain";

/* Tenkte skårer til prøvesidene. De finnes bare i nettleseren, er merket som demonstrasjon, og lagres aldri i databasen.
 * Etikken regnes med appens egen formel når de tre andre skårene finnes. */

/** `null` betyr at skåren mangler. */
export interface DemoValue {
  value: number | null;
  confidence: number;
}
export const OWN_DIMENSIONS = ["health", "environment", "welfare"] as const;
type OwnDimension = (typeof OWN_DIMENSIONS)[number];
export type DemoSet = Record<OwnDimension, DemoValue> & {
  /** Uten egen verdi regnes etikken av de tre andre. */
  ethics?: DemoValue;
};

/** De fire nivåene av sikkerhet i dag, med en verdi midt i hvert. */
export const CONFIDENCE_LEVELS = [
  { value: 0.1, label: "Foreløpig (under 0,2)" },
  { value: 0.35, label: "Svakt (0,2–0,5)" },
  { value: 0.65, label: "Moderat (0,5–0,8)" },
  { value: 0.9, label: "Sterkt (0,8 og over)" },
] as const;
const [PRELIMINARY, WEAK, MODERATE, STRONG] = CONFIDENCE_LEVELS.map(({ value }) => value) as [
  number,
  number,
  number,
  number,
];

const at = (value: number | null, confidence = MODERATE): DemoValue => ({ value, confidence });
const set = (health: DemoValue, environment: DemoValue, welfare: DemoValue): DemoSet => ({
  health,
  environment,
  welfare,
});

export interface Scenario {
  id: string;
  label: string;
  first: DemoSet;
  /** Bare i scenarier som handler om å sammenligne. */
  second?: DemoSet;
}
export const SCENARIOS: readonly Scenario[] = [
  { id: "gode", label: "Alle svært gode", first: set(at(92), at(88), at(100)) },
  { id: "darlige", label: "Alle svært dårlige", first: set(at(14), at(9), at(12)) },
  { id: "middels", label: "Alle middels", first: set(at(52), at(48), at(55)) },
  { id: "ulike", label: "Store forskjeller mellom skårene", first: set(at(91), at(12), at(47)) },
  {
    id: "sma",
    label: "Små forskjeller mellom to retter",
    first: set(at(71), at(58), at(66)),
    second: set(at(73), at(56), at(67)),
  },
  {
    id: "grense",
    label: "Nesten like, på hver side av en grense",
    first: set(at(64), at(39), at(64)),
    second: set(at(65), at(40), at(65)),
  },
  {
    id: "en-mangler",
    label: "Én mangler (da mangler også etikken)",
    first: set(at(74), at(61), at(null)),
  },
  { id: "flere-mangler", label: "Flere mangler", first: set(at(74), at(null), at(null)) },
  { id: "ingen", label: "Ingen skårer", first: set(at(null), at(null), at(null)) },
  {
    id: "usikker-hoy",
    label: "Høye skårer, svakt grunnlag",
    first: set(at(88, WEAK), at(84, PRELIMINARY), at(90, WEAK)),
  },
  {
    id: "sikker-lav",
    label: "Lave skårer, sterkt grunnlag",
    first: set(at(18, STRONG), at(24, STRONG), at(21, STRONG)),
  },
  { id: "ytterst", label: "Helt nederst og helt øverst", first: set(at(0), at(100), at(1)) },
];

/** Etikken slik appen ville regnet den, eller manglende når en del mangler. */
export function ethicsOf({ health, environment, welfare }: DemoSet): DemoValue {
  if (health.value === null || environment.value === null || welfare.value === null) {
    return { value: null, confidence: 0 };
  }
  const { value, confidence } = composeRecipeEthicsV2({
    healthValue: health.value,
    environmentValue: environment.value,
    welfareValue: welfare.value,
    healthConfidence: health.confidence,
    environmentConfidence: environment.confidence,
    welfareConfidence: welfare.confidence,
  });
  return { value, confidence };
}

/** Delene i en tenkt helse- eller miljøskår. Vektene er de ekte, og avvikene går opp i null, så delene gir skåren. */
const PARTS: Record<
  "health" | "environment",
  readonly { label: string; weight: number; offset: number }[]
> = {
  health: [
    { label: "Gunstig næringstetthet", weight: 35, offset: 20 },
    { label: "Uheldig næringsbelastning", weight: 35, offset: -30 },
    { label: "Makroprofil/forholdstall", weight: 20, offset: 10 },
    { label: "Kostråd-samsvar (matgruppe)", weight: 10, offset: 15 },
  ],
  environment: [
    { label: "Klimagassutslipp", weight: 25, offset: -20 },
    { label: "Arealbeslag", weight: 15, offset: 10 },
    {
      label: "Biodiversitet og avskoging",
      weight: 20,
      offset: 10,
    },
    { label: "Vannbruk", weight: 10, offset: 5 },
    {
      label: "Eutrofiering og forsuring",
      weight: 10,
      offset: 10,
    },
    {
      label: "Pesticid- og økotoksisk belastning",
      weight: 10,
      offset: 0,
    },
  ],
};

const DEMO_NOTE = "Demonstrasjon: tenkte verdier, ikke en ekte vurdering.";

export function demoScore(
  dimension: ScoreDimension,
  { value, confidence }: DemoValue,
  factors: Factor[] = [],
): Score | undefined {
  if (value === null) return undefined;
  return {
    subjectType: "recipe",
    subjectId: "demonstrasjon",
    dimension,
    basis: "unspecified",
    value,
    confidence,
    formulaVersion: "demonstrasjon",
    dataVersion: "demonstrasjon",
    computedAt: "2026-01-01T00:00:00Z",
    explanation: { summary: DEMO_NOTE, factors, evidenceIds: [], caveats: [DEMO_NOTE] },
    isExampleData: true,
  };
}

type Factor = Score["explanation"]["factors"][number];
const part = (label: string, value: number, weight: number): Factor => ({
  label,
  value: Math.min(100, Math.max(0, value)),
  weight,
  contribution: 0,
  evidenceIds: [],
});

export function partsOf(dimension: OwnDimension, value: number): Factor[] {
  if (dimension === "welfare") {
    // Appens formel er (Σ andel · √velferd)². Her er det planter og én animalsk ingrediens.
    const root = Math.sqrt(value / 100);
    const animal = Math.min(1, Math.max(0.3, 1.1 - root));
    const welfare = 100 * ((root - (1 - animal)) / animal) ** 2;
    return value === 100
      ? [part("Plantebaserte ingredienser", 100, 1)]
      : [part("Plantebaserte ingredienser", 100, 1 - animal), part("Egg", welfare, animal)];
  }
  const total = PARTS[dimension].reduce((sum, { weight }) => sum + weight, 0);
  const room = Math.min(value, 100 - value) / 50;
  return PARTS[dimension].map(({ label, weight, offset }) =>
    part(label, value + offset * room, weight / total),
  );
}

/** Alle skårene i settet, klare til å vises med de ekte komponentene. */
export function demoScores(demo: DemoSet): Score[] {
  const ethics = demo.ethics ?? ethicsOf(demo);
  const all = [
    ...OWN_DIMENSIONS.map((dimension) =>
      demoScore(
        dimension,
        demo[dimension],
        demo[dimension].value === null ? [] : partsOf(dimension, demo[dimension].value),
      ),
    ),
    demoScore(
      "ethics",
      ethics,
      OWN_DIMENSIONS.flatMap((dimension) => {
        const { value } = demo[dimension];
        const label = { health: "Helse", environment: "Miljø", welfare: "Dyrevelferd" }[dimension];
        return value === null
          ? []
          : [part(`${label} (rett)`, value, ETHICS_RECIPE_V2_EXPONENTS[dimension])];
      }),
    ),
  ];
  return all.filter((score) => score !== undefined);
}
