import { POSSIBLE_DENSITY } from "../ingredientLinePresentation";
import { packageWeightGrant } from "../packageWeightNote";
import {
  displayToCanonical,
  ML_PER_SS,
  ML_PER_TS,
  SMALL_VOLUME_ML_THRESHOLD,
  type DisplayUnit,
} from "../units";
import { scaledMassAndVolume, type QuantityLine } from "./line";
import type { Divisibility, IngredientPack, LeftoverRisk, LineQuantityRule } from "./rules";

/**
 * De praktiske mengdene en ingredienslinje kan få, hver med en kostnad for hvor upraktisk den er. Alle tall som styrer
 * valget, står samlet her, så motoren kan justeres uten å endre koden rundt. Rene funksjoner.
 */

/** Runde tall på vekt og målebeger. Jo flere slike steg en mengde består av, desto mindre naturlig er den. */
const NATURAL_STEPS = [0.1, 0.5, 1, 5, 10, 25, 50, 100, 250, 500, 1000] as const;

/** Fineste vanlige steg i hvert område, i g eller ml. Finere steg brukes bare når toleransen krever det. */
const FINEST_STEP: readonly { below: number; step: number }[] = [
  { below: 1, step: 0.1 },
  { below: 5, step: 0.5 },
  { below: 20, step: 1 },
  { below: 100, step: 5 },
  { below: 250, step: 10 },
  { below: 500, step: 25 },
  { below: 1000, step: 50 },
  { below: 2000, step: 100 },
  { below: Infinity, step: 250 },
];

export const COST = {
  /** Avvik lik hele toleransen koster dette. Kostnaden øker med kvadratet, så små avvik er nesten gratis. */
  deviation: 1,
  /** Avvik i seg selv, også når toleransen er vid: 10 % avvik koster 0,1. */
  absoluteDeviation: 1,
  /** Å avvike i det hele tatt. Går mengden opp av seg selv, skal den stå: dobbel oppskrift er dobbelt så mye. */
  anyDeviation: 0.1,
  /** Per dobling av antallet runde steg: 300 g (tre hundregram) er enklere enn 325 g. */
  roundness: 0.1,
  /** Finere mål enn det som er vanlig i området. Dyrere enn hele toleransen i avvik. */
  fineStep: 1.2,
  /** Et annet mål enn kilden bruker. */
  otherMeasure: 0.1,
  /** Målebeger for et volum så lite at en skje er enklere. */
  cupForSpoonful: 0.6,
  /** Et mål som ikke er det foretrukne for varen (antall der vekt er bedre, og omvendt). */
  unpreferredMeasure: 0.8,
  /** En halv eller kvart vare må deles, og deler er vanskeligere å lese enn hele tall. */
  half: 0.4,
  quarter: 0.55,
  /** Noe må veies selv om hele pakninger kunne brukes. */
  weighing: 0.15,
  /** Vekt for noe man ellers teller. En kvart paprika er enklere enn 35 g. */
  weightForCount: 2.4,
  /** Volum eller vekt for en grønnsak kilden måler i volum, når et antall er innenfor toleransen. */
  volumeForCount: 2.4,
  /** Skje for saften av en frukt. En kvart lime som går opp, er enklere enn 2 ts, men 1 ss er bedre enn 20 % for lite. */
  spoonForFruit: 2,
  /** Vekt for en pakning som ikke går opp. 300 g er enklere enn ¾ boks, men en halv boks er greit. */
  weightForPack: 1.7,
  /** En mindre telt del: fedd i stedet for en åttedel av et hvitløkhode. */
  smallerPiece: 1.5,
} as const;

/** Verdien av å slippe en rest av en oppskåret eller åpnet vare. */
export const LEFTOVER_COST: Readonly<Record<LeftoverRisk, number>> = {
  none: 0,
  low: 0.2,
  medium: 0.5,
  high: 0.75,
};

/** ⅛ ts er mindre enn man klarer å måle, så et så lite avvik er alltid innenfor (Kunnskap, #998). */
const SPOON_SLACK_ML = ML_PER_TS / 8;
/** Skjemål, som desimaltall og kostnad. Norske skjesett har ¼, ½ og 1 ts og 1 ss. */
const SPOON_FRACTION_COST: Readonly<Record<number, number>> = {
  0: 0,
  0.25: 0.35,
  0.5: 0.15,
  0.75: 0.4,
};
const LARGEST_TEASPOONS = 4;
const SMALLEST_CUP_ML = 22;
/** Bare så små ting (blader, korn og oliven) teller man i femmere og tiere. 24 egg er 24. */
const LARGEST_ROUND_COUNTED_GRAMS = 5;
/** Fra dette antallet teller man helst i femmere, og herfra i tiere: 20 blader, ikke 21. */
const ROUND_COUNTS = [
  { above: 30, step: 10, cost: 0.4 },
  { above: 10, step: 5, cost: 0.3 },
] as const;
/** Mindre enn dette viser verken en vanlig kjøkkenvekt eller et målebeger, uansett hvor nøyaktig retten er. */
const SMALLEST_WEIGHED_GRAMS = 1;
const SMALLEST_MEASURED_ML = 5;
/** Så lite veies ikke når linjen måles i skje. */
const SMALLEST_REPLACEMENT_GRAMS = 15;
/** Så lite veies ikke når linjen telles. Da er en bit av varen like godt. */
const SMALLEST_REPLACED_COUNT_GRAMS = 5;
/** En del av noe som ellers er helt, veies i så store steg. Et egg varierer mer. */
const PART_OF_WHOLE_STEP_GRAMS = 5;

export type QuantityReason =
  /** Mengden kilden selv oppgir. */
  | "source"
  /** Skal ikke justeres. */
  | "exact"
  | "count"
  | "spoon"
  | "round_number"
  | "whole_packs"
  /** Toleransen krevde et finere mål enn vanlig. */
  | "fine_step"
  /** Ingen praktisk mengde var innenfor toleransen, så den nærmeste er valgt. */
  | "outside_tolerance";

export interface QuantityCandidate {
  unit: DisplayUnit;
  countedUnit?: string;
  quantity: number;
  /** Valgt mengde delt på den nøyaktig skalerte. */
  factor: number;
  /** Så stort avvik det minste skjemålet uansett gir, som andel. Gjelder ikke der presisjon er viktig. */
  slack?: number;
  cost: number;
  reason: QuantityReason;
  pack?: IngredientPack;
}

/** Fjerner flyttallsstøy: 0,1 × 3 er 0,3. */
const clean = (value: number): number => Number(value.toPrecision(12));

const isMultipleOf = (value: number, step: number): boolean =>
  Math.abs(value / step - Math.round(value / step)) < 1e-6;

/** Hvor mange runde steg mengden består av, på en logaritmisk skala. 500 g er 0, 325 g er 3,7. */
function roundnessBits(value: number): number {
  const step = [...NATURAL_STEPS].reverse().find((natural) => isMultipleOf(value, natural));
  return Math.log2(value / (step ?? NATURAL_STEPS[0]));
}

interface Measure {
  unit: DisplayUnit;
  countedUnit?: string;
  /** Den nøyaktig skalerte mengden i dette målet. */
  exact: number;
  cost: number;
  reason: QuantityReason;
}

function candidate(
  { unit, countedUnit, exact, cost, reason }: Measure,
  quantity: number,
  extraCost: number,
  isFine = false,
): QuantityCandidate {
  return {
    unit,
    ...(countedUnit === undefined ? {} : { countedUnit }),
    quantity: clean(quantity),
    factor: quantity / exact,
    cost: cost + extraCost + (isFine ? COST.fineStep : 0),
    reason: isFine ? "fine_step" : reason,
  };
}

/** Nærmeste verdi under og over på steget, uten null. */
function neighbours(value: number, step: number): number[] {
  const below = Math.floor(value / step + 1e-9) * step;
  return [below, below + step].filter((quantity) => quantity > 1e-9).map(clean);
}

/** Runde vekter og volum rundt mengden. */
function roundAmounts(measure: Measure): QuantityCandidate[] {
  const { exact } = measure;
  const finest = FINEST_STEP.find(({ below }) => exact < below)!.step;
  const byQuantity = new Map<number, QuantityCandidate>();
  // De groveste stegene først, så en rund mengde aldri regnes som et fint mål.
  for (const step of [...NATURAL_STEPS].reverse()) {
    if (step < finest / 25) break;
    for (const quantity of neighbours(exact, step)) {
      if (byQuantity.has(quantity)) continue;
      byQuantity.set(
        quantity,
        candidate(measure, quantity, COST.roundness * roundnessBits(quantity), step < finest),
      );
    }
  }
  return [...byQuantity.values()];
}

const DIVISION_STEPS: Readonly<Record<Divisibility, number>> = {
  whole: 1,
  half: 0.5,
  quarter: 0.25,
};

/** Boks, pose og kartong. Bunt og brød er også pakninger, men dem kan man dele. */
const isContainer = (countedUnit: string | undefined): boolean =>
  packageWeightGrant(countedUnit) === "package_weight";

/** Halve fedd, skiver og blad gir bare mening når det er få av dem. */
const FEW_PARTS = 3;

/** Hele stykker, og deler når varen kan deles. Restkostnaden gjelder resten av en oppskåret vare. */
function counts(
  measure: Measure,
  rule: LineQuantityRule,
  gramsEach: number | undefined,
): QuantityCandidate[] {
  const { exact } = measure;
  const usual = DIVISION_STEPS[rule.divisible];
  // Mangler det mindre enn dette, trengs ikke en til.
  if (rule.wholeUp) return [candidate(measure, Math.max(1, Math.ceil(exact - 0.05)), 0)];
  const quantities = new Set<number>();
  const isPack = isContainer(measure.countedUnit);
  const isSmall =
    measure.countedUnit === "blad" ||
    (gramsEach !== undefined && gramsEach <= LARGEST_ROUND_COUNTED_GRAMS);
  // Egg, plater og fileter deles bare når retten krever det nøyaktig.
  const isDivided = rule.divisible !== "whole" || rule.precise === true;
  for (const step of isPack ? [1, 0.5] : [10, 5, 1, 0.5, 0.25]) {
    if (step < 1 && !isPack && !isDivided) continue;
    // Fem og ti stykker er bare runde tall når det er mange.
    if (step <= 1 || (isSmall && exact > 10))
      neighbours(exact, step).forEach((value) => quantities.add(value));
  }
  // En åttedel er det minste man deler noe i, og bare når en kvart er altfor mye.
  if (!isPack && isDivided && exact < 0.1875) quantities.add(0.125);
  return [...quantities].flatMap((quantity) => {
    const isWhole = isMultipleOf(quantity, 1);
    if (!isWhole) {
      const isHalf = isMultipleOf(quantity, 0.5);
      // «1¼ løk» er mer mas enn det er verdt. En kvart er nyttig bare når det trengs mindre enn én.
      if (!isHalf && quantity > 1) return [];
      if (measure.countedUnit !== undefined && quantity > FEW_PARTS) return [];
      return candidate(
        measure,
        quantity,
        (isHalf ? COST.half : COST.quarter) + LEFTOVER_COST[rule.leftover],
        !isMultipleOf(quantity, usual),
      );
    }
    const round = !isSmall ? undefined : ROUND_COUNTS.find(({ above }) => quantity > above);
    const isRound = round === undefined || isMultipleOf(quantity, round.step);
    return candidate(measure, quantity, isRound ? 0 : round.cost);
  });
}

/** Teskjeer og spiseskjeer. ¼ ts er det minste vanlige målet, og ⅛ ts eller en klype brukes bare når mengden er mindre. */
function spoons(
  ml: number,
  costOf: (unit: "ts" | "ss") => number,
  pinchMl?: number,
  isStrict?: true,
): QuantityCandidate[] {
  const teaspoons: Measure = {
    unit: "ts",
    exact: ml / ML_PER_TS,
    cost: costOf("ts"),
    reason: "spoon",
  };
  const tablespoons: Measure = {
    unit: "ss",
    exact: ml / ML_PER_SS,
    cost: costOf("ss"),
    reason: "spoon",
  };
  const fractionCost = (quantity: number) =>
    SPOON_FRACTION_COST[clean(quantity - Math.floor(quantity + 1e-9))] ?? 0;
  const found: QuantityCandidate[] = [];
  if (teaspoons.exact < 0.25) found.push(candidate(teaspoons, 0.125, 0.5));
  if (pinchMl !== undefined && teaspoons.exact < 0.125) {
    const pinches: Measure = {
      unit: "stk",
      countedUnit: "klype",
      exact: ml / pinchMl,
      cost: costOf("ts"),
      reason: "spoon",
    };
    found.push(candidate(pinches, 1, 0.5));
  }
  for (const quantity of new Set(
    [0.25, 0.5, 1].flatMap((step) => neighbours(teaspoons.exact, step)),
  )) {
    if (quantity > LARGEST_TEASPOONS) continue;
    // 1¾, 2¼ og 2¾ ts er tungvint, men bedre enn en mengde utenfor toleransen.
    const isAwkward =
      (quantity > 1.5 && !isMultipleOf(quantity, 0.5)) ||
      (quantity > 3 && !isMultipleOf(quantity, 1));
    // 3 ts er 1 ss. 4 ts er flere skjeer å telle, men er lettere enn 20 ml i et målebeger.
    const asTablespoon = quantity > LARGEST_TEASPOONS - 1 ? 0.5 : quantity === 3 ? 0.25 : 0;
    found.push(candidate(teaspoons, quantity, fractionCost(quantity) + asTablespoon, isAwkward));
  }
  for (const quantity of new Set([0.5, 1].flatMap((step) => neighbours(tablespoons.exact, step)))) {
    if (quantity * ML_PER_SS > SMALL_VOLUME_ML_THRESHOLD) continue;
    // En halv spiseskje er 1½ ts, og 3½ ss er mange skjeer å telle.
    const awkward = quantity < 1 ? 0.15 : quantity > 3 ? 0.25 : 0;
    found.push(candidate(tablespoons, quantity, fractionCost(quantity) + awkward));
  }
  if (isStrict) return found;
  return found.map((option) => ({ ...option, slack: (pinchMl ?? SPOON_SLACK_ML) / ml }));
}

/** Mindre telte deler når varen selv ikke går opp: «1 fedd» i stedet for en åttedel av et hvitløkhode. */
function smallerPieces(line: CandidateLine, grams: number | undefined): QuantityCandidate[] {
  if (grams === undefined) return [];
  // Bare deler varen selv består av. «4 skiver paprika» sier mindre enn «¼ paprika».
  const isNaturalPart = (unit: string) =>
    unit === "fedd" || (unit === "skive" && line.countedUnit === "brød");
  return Object.entries(line.gramPerCountedUnit ?? {}).flatMap(([countedUnit, gramsEach]) =>
    countedUnit === line.countedUnit ||
    !isNaturalPart(countedUnit) ||
    !(gramsEach > 0) ||
    gramsEach >= grams / line.displayQuantity!
      ? []
      : neighbours(grams / gramsEach, 1).map((quantity) =>
          candidate(
            {
              unit: "stk",
              countedUnit,
              exact: grams / gramsEach,
              cost: COST.smallerPiece,
              reason: "count",
            },
            quantity,
            0,
          ),
        ),
  );
}

/** Brukes væsken varen selges i? Sier ikke oppskriften det, kan regelen for ingrediensen gjøre det. */
export const liquidOf = ({ liquid, rule }: CandidateLine): CandidateLine["liquid"] =>
  liquid ?? (rule.weighedDrained ? "drained" : undefined);

/** Antallet i oppskriften når det er pakningen selv som telles, og vekten ikke sier at den er av en annen størrelse. */
function countedPacks(
  line: CandidateLine,
  scale: number,
  { unit, netGrams, netMl }: IngredientPack,
): number | null {
  if (line.displayQuantity === undefined || line.countedUnit !== unit) return null;
  const { grams, ml } = scaledMassAndVolume(line, 1 / line.displayQuantity);
  const packGrams = netGrams ?? grams;
  const packMl = netMl ?? ml;
  const [lowest, highest] = POSSIBLE_DENSITY.liquid;
  const isOtherSize =
    packGrams !== undefined &&
    packMl !== undefined &&
    (packGrams / packMl < lowest || packGrams / packMl > highest);
  return isOtherSize ? null : line.displayQuantity * scale;
}

/**
 * Hvor mange av hver pakning mengden tilsvarer, uavrundet. Regnes uten væske når væsken helles av, ellers i netto
 * mengde. En pakning som ikke kan sammenlignes med linjen, er `null`. Det gjelder også en vare i væske når vi ikke vet
 * om væsken brukes. Er den ene oppgitt i gram og den andre i ml, uten at tettheten er kjent, gjelder antallet når
 * oppskriften selv teller pakninger: «1 boks» kokosmelk.
 */
export function packShares(line: CandidateLine, scale: number): (number | null)[] {
  const { grams, ml } = measuredAmount(line, scale);
  const liquid = liquidOf(line);
  return (line.rule.packs ?? []).map((pack) => {
    const { netGrams, netMl, drainedGrams } = pack;
    const drained = liquid === "drained" ? drainedGrams : undefined;
    if (drainedGrams !== undefined && liquid === undefined) return null;
    // Er vekten på linjen alt uten væske, kan den bare sammenlignes med en pakning der vi vet hva som er igjen.
    if (liquid === "drained" && line.edibleFraction === undefined && drained === undefined)
      return null;
    const need =
      drained !== undefined && grams !== undefined
        ? grams * (line.edibleFraction ?? 1)
        : netMl !== undefined
          ? ml
          : grams;
    return need === undefined
      ? countedPacks(line, scale, pack)
      : need / (drained ?? netGrams ?? netMl!);
  });
}

function wholePacks(line: CandidateLine, scale: number, cost: number): QuantityCandidate[] {
  // Et intervall sier at mengden er fri, så det vises i mengden selv og ikke som «1–2 pakker».
  if (line.displayQuantityMin !== undefined) return [];
  return packShares(line, scale).flatMap((exact, index) =>
    exact === null
      ? []
      : neighbours(exact, 1).map((quantity) => {
          const pack = line.rule.packs![index]!;
          const measure = { unit: "stk", countedUnit: pack.unit, exact, cost } as const;
          return { ...candidate({ ...measure, reason: "whole_packs" }, quantity, 0), pack };
        }),
  );
}

/** Linjen med alt motoren trenger. */
export interface CandidateLine extends QuantityLine {
  rule: LineQuantityRule;
  /** Brukes væsken i boksen, eller helles den av? Utelatt når varen ikke ligger i væske. */
  liquid?: "used" | "drained";
  /** Er det væske (melk, vann, kraft, saft)? */
  isLiquid?: true;
  /** Andelen av vekten på linjen som er uten væske. Utelatt når vekten alt er det. */
  edibleFraction?: number;
}

/**
 * Massen og volumet mengdene velges fra. Oppgir kilden både vekt og et mål («½ ts (2,3 g)»), gjelder målet for volumet.
 * Regnet fra vekten og tettheten ville ½ ts natron blitt til 0,38 ts.
 */
export function measuredAmount(
  line: CandidateLine,
  scale: number,
): { grams?: number; ml?: number } {
  const amount = scaledMassAndVolume(line, scale);
  if (line.practicalMeasure === undefined) return amount;
  const { quantity, unit } = line.practicalMeasure;
  return { ...amount, ml: displayToCanonical(quantity * scale, unit).quantity };
}

/**
 * Antallet hele varer en linje i volum svarer til («7 dl hakket squash» er 1½ squash). `undefined` når den skal bli i
 * volum: væske, så lite at en skje er enklere, bakst, ting som er for små eller for mange til å telles, og når vekten
 * er ukjent.
 */
function countForVolume(
  { displayUnit, practicalMeasure, gramPerPiece, isLiquid, rule }: CandidateLine,
  { grams, ml }: { grams?: number; ml?: number },
): { count: number; gramPerPiece: number } | undefined {
  const isVolume = displayUnit === "ml" || displayUnit === "ss" || displayUnit === "ts";
  if (!rule.countable || rule.precise || isLiquid || !isVolume || practicalMeasure)
    return undefined;
  if (rule.measure !== undefined && rule.measure !== "count") return undefined;
  if (grams === undefined || ml === undefined || ml <= SMALL_VOLUME_ML_THRESHOLD) return undefined;
  if (gramPerPiece === undefined || gramPerPiece <= LARGEST_ROUND_COUNTED_GRAMS) return undefined;
  const count = grams / gramPerPiece;
  return rule.weightFrom !== undefined && count >= rule.weightFrom
    ? undefined
    : { count, gramPerPiece };
}

/** Mindre enn dette skjærer man ikke av en frukt for å presse den. */
const SMALLEST_PRESSED_PART = 0.25;

/**
 * Saften av en frukt («saften av ½ lime») i hele og delte frukter, eller i skje når de ikke går opp. `undefined` når
 * linjen ikke er saft målt i hele frukter, eller når vi ikke vet hvor mye saft det er i én. Saft veies aldri.
 */
function juiceCandidates(
  line: CandidateLine,
  scale: number,
  ml: number | undefined,
): QuantityCandidate[] | undefined {
  const { displayQuantity, displayQuantityMin, displayUnit, countedUnit, isLiquid, rule } = line;
  if (displayUnit !== "stk" || countedUnit !== undefined || !isLiquid || rule.precise)
    return undefined;
  if (displayQuantity === undefined || ml === undefined) return undefined;
  const count: Measure = { unit: "stk", exact: displayQuantity * scale, cost: 0, reason: "count" };
  const mlEach = ml / count.exact;
  const inVolume: CandidateLine = {
    ...line,
    displayUnit: "ml",
    displayQuantity: displayQuantity * mlEach,
    ...(displayQuantityMin === undefined
      ? {}
      : { displayQuantityMin: displayQuantityMin * mlEach }),
  };
  return [
    ...counts(count, rule, undefined).filter(({ quantity }) => quantity >= SMALLEST_PRESSED_PART),
    ...quantityCandidates(inVolume, scale)
      .filter(({ unit }) => unit !== "g")
      .map((option) => ({ ...option, cost: option.cost + COST.spoonForFruit })),
  ];
}

/** Alle praktiske mengder for linjen, uten hensyn til toleransen. Tom når linjen ikke har mengde. */
export function quantityCandidates(line: CandidateLine, scale: number): QuantityCandidate[] {
  const { displayQuantity, displayUnit, countedUnit, rule } = line;
  if (displayQuantity === undefined || displayUnit === undefined) return [];
  const { grams, ml } = measuredAmount(line, scale);
  const juice = juiceCandidates(line, scale, ml);
  if (juice) return juice;
  const measured = line.practicalMeasure?.unit ?? displayUnit;
  const switchCost = (unit: DisplayUnit) => (unit === measured ? 0 : COST.otherMeasure);
  const preference = (measure: NonNullable<LineQuantityRule["measure"]>) =>
    rule.measure === undefined || rule.measure === measure ? 0 : COST.unpreferredMeasure;
  const packs = wholePacks(line, scale, preference("count"));
  // Uten hele pakninger må noe veies, og resten av pakningen blir stående. Et intervall går aldri opp i pakninger.
  const opened =
    rule.packs?.length && line.displayQuantityMin === undefined
      ? COST.weighing + LEFTOVER_COST[rule.leftover]
      : 0;
  const weight = (cost: number): QuantityCandidate[] =>
    grams === undefined
      ? []
      : roundAmounts({
          unit: "g",
          exact: grams,
          cost: cost + opened,
          reason: "round_number",
        }).filter(({ quantity }) => quantity >= SMALLEST_WEIGHED_GRAMS);

  if (displayUnit === "stk") {
    const count = displayQuantity * scale;
    const isMany = rule.weightFrom !== undefined && count >= rule.weightFrom && grams !== undefined;
    const prefersWeight = isMany || rule.measure === "weight";
    if (
      rule.weightBelow &&
      !rule.precise &&
      grams !== undefined &&
      count < rule.weightBelow.count
    ) {
      const part: Measure = { unit: "g", exact: grams, cost: 0, reason: "round_number" };
      return neighbours(grams, PART_OF_WHOLE_STEP_GRAMS).map((quantity) =>
        candidate(part, quantity, 0),
      );
    }
    const replaces = grams !== undefined && grams >= SMALLEST_REPLACED_COUNT_GRAMS;
    return [
      // Så mange telles ikke: 300–375 g sjampinjong, ikke 16–21 stykker.
      ...(isMany
        ? []
        : counts(
            {
              unit: "stk",
              ...(countedUnit === undefined ? {} : { countedUnit }),
              exact: count,
              cost: prefersWeight ? COST.unpreferredMeasure : 0,
              reason: "count",
            },
            rule,
            grams === undefined ? undefined : grams / count,
          )),
      ...(prefersWeight || rule.precise || (replaces && rule.measure !== "count")
        ? weight(
            prefersWeight ? 0 : isContainer(countedUnit) ? COST.weightForPack : COST.weightForCount,
          )
        : []),
      ...smallerPieces(line, grams),
      ...packs.filter((option) => option.countedUnit !== countedUnit),
    ];
  }

  const counted = countForVolume(line, { grams, ml });
  if (counted) {
    const countMeasure: Measure = { unit: "stk", exact: counted.count, cost: 0, reason: "count" };
    const volumeOnly = { ...line, rule: { ...rule, countable: undefined } };
    return [
      ...counts(countMeasure, rule, counted.gramPerPiece),
      ...quantityCandidates(volumeOnly, scale).map((option) => ({
        ...option,
        cost: option.cost + COST.volumeForCount,
      })),
    ];
  }

  // En vekt under et halvt gram på en vanlig kjøkkenvekt er ikke målbar, så små mengder kan også gå over til skje.
  const spoonful = ml !== undefined && ml <= SMALL_VOLUME_ML_THRESHOLD;
  const isWeighed = measured === "g";
  const usesSpoons =
    spoonful && (!isWeighed || rule.measure === "spoon" || (grams !== undefined && grams < 3));
  const volume: QuantityCandidate[] =
    ml === undefined ||
    (isWeighed && rule.measure !== "volume") ||
    ml < (rule.precise ? SMALLEST_MEASURED_ML : SMALLEST_CUP_ML)
      ? []
      : roundAmounts({
          unit: "ml",
          exact: ml,
          cost:
            switchCost("ml") +
            preference("volume") +
            opened +
            (ml < SMALL_VOLUME_ML_THRESHOLD ? COST.cupForSpoonful : 0) +
            (ml < SMALLEST_CUP_ML ? COST.fineStep : 0),
          reason: "round_number",
        });
  const byWeight = isWeighed
    ? weight(preference("weight"))
    : rule.measure === "weight"
      ? weight(COST.otherMeasure)
      : grams !== undefined && (rule.precise || grams >= SMALLEST_REPLACEMENT_GRAMS)
        ? weight(COST.fineStep)
        : [];
  return [
    ...byWeight,
    ...(usesSpoons
      ? spoons(
          ml,
          (unit) => switchCost(unit) + preference("spoon"),
          // Et intervall trenger to tall i samme mål, og det finnes bare én klype.
          line.displayQuantityMin === undefined ? rule.pinchMl : undefined,
          rule.strictSpoon,
        )
      : []),
    ...volume,
    ...packs,
  ];
}
