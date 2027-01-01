import type { DisplayUnit } from "../units";
import {
  COST,
  quantityCandidates,
  type CandidateLine,
  type QuantityCandidate,
  type QuantityReason,
} from "./candidates";
import type { IngredientPack, LineQuantityRule } from "./rules";

/**
 * Den praktiske mengden på hver linje når en oppskrift lages til et annet antall porsjoner (#998). Motoren går alltid ut
 * fra oppskriftens egne mengder, aldri fra en avrundet mengde, og samme oppskrift, skala og regler gir alltid samme svar.
 *
 * 1. Hver linje får sine praktiske mengder (`candidates.ts`) og en kostnad for avvik og tungvinthet.
 * 2. Mengder utenfor linjens toleranse forkastes. Er ingen igjen, brukes den nærmeste, og linjen merkes.
 * 3. Linjer som skal holde forholdet, velges samlet.
 * 4. Til slutt vurderes hele retten: linjene justeres hvis summen eller energien ellers blir for skjev.
 */

export interface PracticalLine extends CandidateLine {
  /** Skal ikke røres: anslag kokken ikke måler opp, og linjer uten mengde. */
  isFixed?: true;
  /** Det linjen veier i retten slik oppskriften er skrevet, i gram. Brukes bare til å vurdere hele retten. */
  mass?: number;
  /** Energien fra linjen slik oppskriften er skrevet, i kcal. */
  energy?: number;
}

/** Det motoren kan få vite om resten av kjøkkenet. Lagres av den som sender det, så en planlagt rett ikke endrer seg. */
export interface QuantityContext {
  /** Linjer der en rest av en oppskåret vare alt har et bruk, i en annen rett eller på lager. */
  leftoverIsUsed?: ReadonlySet<number>;
}

export interface PracticalQuantity {
  /** Det praktiske målet: enhet, og telt delenhet eller pakning når det er en. */
  unit: DisplayUnit;
  countedUnit?: string;
  quantity: number;
  /** Nedre verdi i samme mål når kilden oppgir et intervall. */
  quantityMin?: number;
  /** Valgt mengde delt på den nøyaktig skalerte. Næring, miljø og pris følger denne. */
  factor: number;
  reason: QuantityReason;
  /** Hele pakninger mengden består av. */
  pack?: IngredientPack;
}

/**
 * Hele retten: opptil 7 % mer eller mindre mat, energi eller væske enn beregnet merkes ikke. Kostnaden øker raskt etter
 * det, så retten normalt holder seg innenfor 8 %, og over 12 % velges heller et tungvint mål.
 */
const BALANCE = { unnoticed: 0.07, limit: 0.09, cost: 0.5, never: 0.12, neverCost: 5 } as const;
/** Linjer som skal holde forholdet: så mye kan en linje avvike fra de andre før det koster som et fullt avvik. */
const RATIO_LIMIT = 0.025;
/** Så mange av de beste mengdene per linje vurderes når hele retten skal gå opp. */
const CONSIDERED = 8;
const MAX_ADJUSTMENTS = 20;
const EPSILON = 1e-9;
/**
 * Hvor mye mer eller mindre som spises enn beregnet. Når en linje rundes opp fordi resten blir igjen (`wholeUp`), spises
 * det ikke mer av den grunn. Næring og miljø følger dette tallet, og innkjøp og pris følger `factor`.
 */
export const eatenFactor = (
  { rule }: Pick<PracticalLine, "rule">,
  quantity: Pick<PracticalQuantity, "factor"> | null | undefined,
): number => (rule.wholeUp ? 1 : (quantity?.factor ?? 1));
/** Mindre avvik enn dette er støy fra omregningen, ikke en annen mengde. */
const SAME_AMOUNT = 0.005;

/** Toleransen for en bestemt mengde. Skjeer får minst det avviket en måleskje uansett gir. */
function toleranceFor(
  { tolerance, precise }: LineQuantityRule,
  { slack = 0 }: QuantityCandidate,
): LineQuantityRule["tolerance"] {
  return precise
    ? tolerance
    : { up: Math.max(tolerance.up, slack), down: Math.max(tolerance.down, slack) };
}

const isWithin = (rule: LineQuantityRule, option: QuantityCandidate): boolean => {
  const { up, down } = toleranceFor(rule, option);
  return option.factor <= 1 + up + EPSILON && option.factor >= 1 - down - EPSILON;
};

function deviationCost(rule: LineQuantityRule, option: QuantityCandidate): number {
  const deviation = Math.abs(option.factor - 1);
  if (deviation < SAME_AMOUNT) return 0;
  const { up, down } = toleranceFor(rule, option);
  const limit = Math.max(option.factor > 1 ? up : down, EPSILON);
  return (
    COST.anyDeviation +
    COST.deviation * (deviation / limit) ** 2 +
    COST.absoluteDeviation * deviation
  );
}

/** Laveste kostnad først. Like gode: minst avvik, så partall, så det ikke alltid rundes samme vei. */
const byCost = (a: QuantityCandidate, b: QuantityCandidate): number => {
  const cost = a.cost - b.cost;
  if (Math.abs(cost) > EPSILON) return cost;
  const deviation = Math.abs(a.factor - 1) - Math.abs(b.factor - 1);
  if (Math.abs(deviation) > EPSILON) return deviation;
  return (a.quantity % 2) - (b.quantity % 2) || a.quantity - b.quantity;
};

/** Praktiske mengder innenfor toleransen, den beste først. Alltid minst én når linjen har mengde. */
function ranked(line: PracticalLine, scale: number): QuantityCandidate[] {
  const all = quantityCandidates(line, scale).filter((option) => keepsVolume(line, scale, option));
  const { rule } = line;
  const allowed = all
    .filter((option) => isWithin(rule, option))
    .map((option) => ({ ...option, cost: option.cost + deviationCost(rule, option) }))
    .sort(byCost);
  if (allowed.length > 0) return allowed;
  // Ingen praktisk mengde er nær nok: 1 egg til 4 porsjoner, laget til 1. Da gjelder den nærmeste. Tåler retten mindre
  // av noe bedre enn mer, teller for mye tyngst: ⅜ ts salt blir ¼ ts, for det kan ikke tas ut igjen.
  const { up, down } = rule.tolerance;
  const distance = ({ factor, cost }: QuantityCandidate) =>
    (Math.abs(factor - 1) * (up + down)) / 2 / Math.max(factor > 1 ? up : down, EPSILON) +
    cost / 20;
  const nearest = all
    .filter(
      ({ reason }) => line.rule.precise || reason !== "fine_step" || line.displayUnit === "stk",
    )
    .reduce<QuantityCandidate | undefined>(
      (best, option) => (best && distance(best) <= distance(option) ? best : option),
      undefined,
    );
  return nearest ? [{ ...nearest, reason: "outside_tolerance" }] : [];
}

/** Nedre verdi i samme mål som den valgte, valgt etter de samme reglene. */
function lowerBound(
  line: PracticalLine,
  scale: number,
  chosen: QuantityCandidate,
): number | undefined {
  const { displayQuantity, displayQuantityMin } = line;
  if (displayQuantity === undefined || displayQuantityMin === undefined) return undefined;
  const share = displayQuantityMin / displayQuantity;
  const exactMin = (chosen.quantity / chosen.factor) * share;
  const sameMeasure = quantityCandidates(line, scale * share)
    .filter(
      (option) =>
        option.unit === chosen.unit &&
        option.countedUnit === chosen.countedUnit &&
        option.pack === chosen.pack &&
        option.quantity < chosen.quantity &&
        isCloseToVolume(line, option),
    )
    .map((option) => ({
      ...option,
      cost: option.cost + deviationCost(line.rule, option),
    }));
  const [best] = sameMeasure.filter((option) => isWithin(line.rule, option)).sort(byCost);
  // Uten et praktisk tall innenfor toleransen er det nærmeste bedre enn å late som om intervallet er borte.
  const nearest = sameMeasure.sort(
    (a, b) => Math.abs(a.quantity - exactMin) - Math.abs(b.quantity - exactMin) || byCost(a, b),
  )[0];
  return (best ?? nearest)?.quantity;
}

/** Så langt kan antallet være fra volumet i kilden. Skjønn, og likt for alle varer (Kunnskap, #1099). */
const COUNT_FOR_VOLUME_LIMIT = 0.2;

/** Antall hele varer for en linje kilden måler i volum. En klype og en hel pakning er ikke det. */
const isCountForVolume = (line: PracticalLine, option: QuantityCandidate): boolean =>
  line.displayUnit !== "stk" &&
  option.unit === "stk" &&
  option.countedUnit === undefined &&
  option.pack === undefined;

const isCloseToVolume = (line: PracticalLine, option: QuantityCandidate): boolean =>
  !isCountForVolume(line, option) ||
  Math.abs(option.factor - 1) <= COUNT_FOR_VOLUME_LIMIT + EPSILON;

/**
 * Volumet vises bare i antall når antallet er nær nok, også i begge endene av et intervall. Ellers ville «100 ml løk»
 * blitt «¼ løk», og «60–120 ml løk» blitt «½ løk».
 */
const keepsVolume = (line: PracticalLine, scale: number, option: QuantityCandidate): boolean =>
  isCloseToVolume(line, option) &&
  (line.displayQuantityMin === undefined ||
    !isCountForVolume(line, option) ||
    lowerBound(line, scale, option) !== undefined);

/** Kildens mengde ganget med skalaen. */
function plainQuantity(
  line: PracticalLine,
  scale: number,
  reason: QuantityReason,
): PracticalQuantity {
  const { quantity, unit } = line.practicalMeasure ?? {
    quantity: line.displayQuantity!,
    unit: line.displayUnit!,
  };
  const share =
    line.displayQuantityMin === undefined
      ? undefined
      : line.displayQuantityMin / line.displayQuantity!;
  return {
    unit,
    ...(line.countedUnit !== undefined && unit === "stk" ? { countedUnit: line.countedUnit } : {}),
    quantity: quantity * scale,
    ...(share === undefined ? {} : { quantityMin: quantity * scale * share }),
    factor: 1,
    reason,
  };
}

/** Nøyaktig nok for en god kjøkkenvekt, men uten flere siffer enn man kan lese av. */
function exactQuantity(line: PracticalLine, scale: number): PracticalQuantity {
  const plain = plainQuantity(line, scale, "exact");
  const readable = (value: number) => Number(value.toPrecision(3));
  const quantity = readable(plain.quantity);
  return {
    ...plain,
    quantity,
    ...(plain.quantityMin === undefined ? {} : { quantityMin: readable(plain.quantityMin) }),
    factor: quantity / plain.quantity,
  };
}

/**
 * Ved oppskriftens eget antall porsjoner gjelder målet kilden selv bruker. Omregnede kopper og pund (237 ml, 454 g) er
 * ikke kildens mål, og gjøres praktiske også der.
 */
function keepsSourceAmount(line: PracticalLine): boolean {
  if (line.practicalMeasure) {
    const { quantity, unit } = line.practicalMeasure;
    return unit !== "ml" || Number.isInteger(quantity);
  }
  const measuresInSource =
    line.displayUnit === "stk" || line.displayUnit === "ts" || line.displayUnit === "ss";
  return measuresInSource || line.isMetricInSource === true;
}

interface Choice {
  line: PracticalLine;
  options: QuantityCandidate[];
  selected: QuantityCandidate;
}

/** Velger mengdene i en gruppe slik at de følger hverandre: like mye mer av melet som av melken. */
function chooseTogether(group: Choice[]): void {
  const factors = new Set(group.flatMap(({ options }) => options.map(({ factor }) => factor)));
  let best: { cost: number; picks: QuantityCandidate[] } | undefined;
  for (const common of [1, ...factors]) {
    let cost = 0;
    const picks = group.map(({ options }) => {
      const costOf = (option: QuantityCandidate) =>
        option.cost + ((option.factor - common) / RATIO_LIMIT) ** 2;
      const pick = options.reduce((a, b) => (costOf(b) < costOf(a) - EPSILON ? b : a));
      cost += costOf(pick);
      return pick;
    });
    if (best === undefined || cost < best.cost - EPSILON) best = { cost, picks };
  }
  group.forEach((choice, index) => (choice.selected = best!.picks[index]!));
}

/**
 * Linjer med samme mengde og de samme valgene, som 250 g kalv og 250 g svin. De justeres sammen, så like mengder i
 * kilden forblir like.
 */
function twins(choices: readonly Choice[]): Choice[][] {
  const byOptions = new Map<string, Choice[]>();
  for (const choice of choices) {
    const { displayQuantity, displayQuantityMin } = choice.line;
    const options = choice.options.map(({ unit, countedUnit, quantity, factor, cost }) =>
      [unit, countedUnit, quantity, factor.toFixed(6), cost.toFixed(6)].join(" "),
    );
    const key = [displayQuantity, displayQuantityMin, ...options].join("|");
    byOptions.set(key, [...(byOptions.get(key) ?? []), choice]);
  }
  return [...byOptions.values()];
}

/** Justerer enkeltlinjer når retten samlet blir for stor, for liten eller får for mye eller lite energi. */
function balance(all: readonly PracticalLine[], choices: Choice[]): void {
  const liquidMass = ({ isLiquid, mass = 0 }: PracticalLine) => (isLiquid ? mass : 0);
  // Er det bare én væske, gjelder toleransen på linjen. Ellers kunne den aldri rundes til én hel boks.
  const hasSeveralLiquids = all.filter((line) => liquidMass(line) > 0).length > 1;
  const totals = [
    ({ mass = 0 }: PracticalLine) => mass,
    ({ energy = 0 }: PracticalLine) => energy,
    ...(hasSeveralLiquids ? [liquidMass] : []),
  ].flatMap((measure) => {
    const total = all.reduce((sum, line) => sum + measure(line), 0);
    return total > 0 ? [{ measure, total }] : [];
  });
  const imbalance = (replaced: readonly Choice[], option: QuantityCandidate): number =>
    totals.reduce((sum, { measure, total }) => {
      const extra = choices.reduce((deviation, choice) => {
        const factor = eatenFactor(
          choice.line,
          replaced.includes(choice) ? option : choice.selected,
        );
        return deviation + (factor - 1) * measure(choice.line);
      }, 0);
      const share = Math.abs(extra / total);
      const noticed = Math.max(0, share - BALANCE.unnoticed);
      return (
        sum +
        BALANCE.cost * (noticed / (BALANCE.limit - BALANCE.unnoticed)) ** 2 +
        (share > BALANCE.never ? BALANCE.neverCost : 0)
      );
    }, 0);
  const adjustable = twins(choices.filter(({ line }) => line.rule.ratioGroup === undefined));
  // Den endringen som hjelper mest, tas først. Da er det ikke rekkefølgen i oppskriften som avgjør hvem som justeres.
  for (let round = 0; round < MAX_ADJUSTMENTS; round += 1) {
    let best: { gain: number; group: Choice[]; rank: number } | undefined;
    for (const group of adjustable) {
      const [{ selected, options }] = group as [Choice];
      const current = group.length * selected.cost + imbalance(group, selected);
      for (const [rank, option] of options.slice(0, CONSIDERED).entries()) {
        const gain = current - group.length * option.cost - imbalance(group, option);
        if (gain > (best?.gain ?? 0) + EPSILON) best = { gain, group, rank };
      }
    }
    if (!best) return;
    // Samme plass i listen er samme mengde, men hver linje beholder sin egen pakning.
    for (const choice of best.group) choice.selected = choice.options[best.rank]!;
  }
}

/**
 * Antallet for en grønnsak kilden måler i volum, ved oppskriftens eget porsjonstall. Mengden er oppskriftens egen, bare
 * i et annet mål, så `factor` er 1: næring, skår og pris er de samme som før.
 */
function countAtOwnServings(line: PracticalLine): PracticalQuantity | undefined {
  if (line.displayUnit === "stk" || !line.rule.countable) return undefined;
  const [best] = ranked(line, 1);
  if (best?.unit !== "stk" || best.pack || best.reason === "outside_tolerance") return undefined;
  const quantityMin = lowerBound(line, 1, best);
  return {
    unit: "stk",
    quantity: best.quantity,
    ...(quantityMin === undefined ? {} : { quantityMin }),
    factor: 1,
    reason: best.reason,
  };
}

/** Skal mengden i linjen velges av motoren, eller stå? `null` når linjen ikke har mengde. */
function fixedQuantity(line: PracticalLine, scale: number): PracticalQuantity | null | undefined {
  if (!(line.displayQuantity! > 0) || line.displayUnit === undefined || !(scale > 0)) return null;
  // Et anslag måles ikke opp. Tallet avrundes der det vises, og næringen følger det nøyaktige.
  if (line.isFixed) return plainQuantity(line, scale, "exact");
  if (line.rule.exact) return exactQuantity(line, scale);
  if (Math.abs(scale - 1) >= EPSILON) return undefined;
  return (
    countAtOwnServings(line) ??
    (keepsSourceAmount(line) ? plainQuantity(line, scale, "source") : undefined)
  );
}

/**
 * Mengdene kokken skal måle opp, i samme rekkefølge som linjene. `null` for linjer uten mengde. `scale` er forholdet
 * mellom ønsket mengde mat og oppskriftens egen.
 */
export function practicalQuantities(
  lines: readonly PracticalLine[],
  scale: number,
  context: QuantityContext = {},
): (PracticalQuantity | null)[] {
  const fixed = lines.map((line) => fixedQuantity(line, scale));
  const choices = new Map<number, Choice>();
  lines.forEach((original, index) => {
    if (fixed[index] !== undefined) return;
    const line: PracticalLine = context.leftoverIsUsed?.has(index)
      ? { ...original, rule: { ...original.rule, leftover: "none" } }
      : original;
    const options = ranked(line, scale);
    if (options[0]) choices.set(index, { line, options, selected: options[0] });
  });

  const groups = new Map<number, Choice[]>();
  for (const choice of choices.values()) {
    const { ratioGroup } = choice.line.rule;
    // En linje som uansett er langt unna (⅛ ts der det trengs 0,04), skal ikke dra de andre med seg.
    if (ratioGroup === undefined || choice.selected.reason === "outside_tolerance") continue;
    groups.set(ratioGroup, [...(groups.get(ratioGroup) ?? []), choice]);
  }
  for (const group of groups.values()) if (group.length > 1) chooseTogether(group);
  balance(lines, [...choices.values()]);

  return lines.map((line, index) => {
    const kept = fixed[index];
    if (kept !== undefined) return kept;
    const choice = choices.get(index);
    if (!choice) return exactQuantity(line, scale);
    const { unit, countedUnit, quantity, factor, reason, pack } = choice.selected;
    const quantityMin = lowerBound(line, scale, choice.selected);
    return {
      unit,
      ...(countedUnit === undefined ? {} : { countedUnit }),
      quantity,
      ...(quantityMin === undefined ? {} : { quantityMin }),
      factor,
      reason,
      ...(pack ? { pack } : {}),
    };
  });
}

/** Reglene for en mengde uten egen linje, som vannet i et steg. */
const LOOSE_AMOUNT_RULE: LineQuantityRule = {
  tolerance: { up: 0.15, down: 0.15 },
  divisible: "half",
  leftover: "none",
};

/** En praktisk mengde nær den oppgitte, for mengder i fritekst uten en ingredienslinje. */
export function nearestPracticalAmount(
  quantity: number,
  unit: DisplayUnit,
): { quantity: number; unit: DisplayUnit } {
  const line = { displayQuantity: quantity, displayUnit: unit, rule: LOOSE_AMOUNT_RULE };
  const [best] = ranked(line, 1);
  return best ?? { quantity, unit };
}
