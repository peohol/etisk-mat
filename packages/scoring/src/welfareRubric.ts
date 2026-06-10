import { FORMULA_VERSIONS } from "./versions";

/**
 * Velferdsrubrikk `welfare-rubric@0.1.0` (oppdrettsfisk) – GODKJENT (forslag 07, ADR 0038).
 *
 * Avbilder kildebelagte RÅDATA (særlig sjøfasedødelighet) til Welfare Quality-delskårene `wq_*` i
 * `[0, 100]`, som `welfare@1.0.0` konsumerer. Rubrikken er KONSERVATIV (godkjent streng fiskemodell):
 * ved usikkerhet trekkes delskåren ned, ikke opp. Vektene/kurven er repo-eiers vedtatte valg.
 *
 * Avgrensning: gjelder oppdrettsfisk. Landdyr/villfanget fisk får egne rubrikker senere.
 */

export type WqUnit =
  | "wq_feeding"
  | "wq_environment"
  | "wq_health"
  | "wq_behaviour"
  | "wq_slaughter";

export interface FishWelfareRubricInput {
  /** Beregnet dødelighetsrisiko i sjøfasen, i prosent `[0, 100]` (kildebelagt rådata). */
  seaPhaseMortalityPct: number;
  /**
   * Er stressende avlusing (mekanisk/termisk) dokumentert? Default `true` (føre-var: norsk
   * oppdrett har omfattende avlusing). Trekker `wq_slaughter` ned.
   */
  stressfulDelousing?: boolean;
}

export interface FishWelfareRubricSubscore {
  unit: WqUnit;
  /** Verdi i `[0, 100]`. */
  value: number;
  rationale: string;
}

export interface FishWelfareRubricResult {
  formulaVersion: string;
  subscores: FishWelfareRubricSubscore[];
}

/** Knekkpunkter for dødelighet → `wq_health` (vedtatt): ≤5 %→70, 10 %→45, 15 %→25, ≥20 %→10. */
const HEALTH_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [5, 70],
  [10, 45],
  [15, 25],
  [20, 10],
];

/** Sjablongverdier for sjømerd-hold (vedtatt 0.1.0; raffineres når egne bevistyper finnes). */
const ENVIRONMENT_DEFAULT = 35; // lus/vannkvalitet/tetthet i sjømerd
const BEHAVIOUR_DEFAULT = 40; // begrenset naturlig atferd i merd
const FEEDING_DEFAULT = 55; // fôring i hovedsak ivaretatt
const SLAUGHTER_BASE = 55;
const DELOUSING_PENALTY = 10; // stressende avlusing trekker håndtering/slakt ned

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Stykkevis-lineær avbildning sjøfasedødelighet (%) → `wq_health` `[0, 100]`. */
export function mortalityToHealthSubscore(seaPhaseMortalityPct: number): number {
  const pct = Math.max(0, seaPhaseMortalityPct);
  const first = HEALTH_ANCHORS[0]!;
  const last = HEALTH_ANCHORS[HEALTH_ANCHORS.length - 1]!;
  if (pct <= first[0]) return first[1];
  if (pct >= last[0]) return last[1];
  for (let i = 0; i < HEALTH_ANCHORS.length - 1; i += 1) {
    const [x0, y0] = HEALTH_ANCHORS[i]!;
    const [x1, y1] = HEALTH_ANCHORS[i + 1]!;
    if (pct >= x0 && pct <= x1) {
      const t = (pct - x0) / (x1 - x0);
      return round1(clamp(y0 + t * (y1 - y0), 0, 100));
    }
  }
  return last[1];
}

/**
 * Beregner de fem `wq_*`-delskårene for oppdrettsfisk fra rådata. Ren funksjon, kaster ikke.
 */
export function mapFishWelfareRubric(input: FishWelfareRubricInput): FishWelfareRubricResult {
  const stressfulDelousing = input.stressfulDelousing ?? true;
  const health = mortalityToHealthSubscore(input.seaPhaseMortalityPct);
  const slaughter = clamp(SLAUGHTER_BASE - (stressfulDelousing ? DELOUSING_PENALTY : 0), 0, 100);

  const subscores: FishWelfareRubricSubscore[] = [
    {
      unit: "wq_health",
      value: health,
      rationale: `Sjøfasedødelighet ${input.seaPhaseMortalityPct} % → ${health}/100 (vedtatt kurve)`,
    },
    {
      unit: "wq_environment",
      value: ENVIRONMENT_DEFAULT,
      rationale: "Sjømerd: lus/vannkvalitet/tetthet (sjablong; raffineres med egne bevis)",
    },
    {
      unit: "wq_behaviour",
      value: BEHAVIOUR_DEFAULT,
      rationale: "Begrenset naturlig atferd i merd (sjablong)",
    },
    {
      unit: "wq_slaughter",
      value: slaughter,
      rationale: stressfulDelousing
        ? `Håndtering/avlusing som velferdsrisiko (${SLAUGHTER_BASE} − ${DELOUSING_PENALTY})`
        : `Håndtering/slakt (${SLAUGHTER_BASE}, ingen dokumentert stressende avlusing)`,
    },
    {
      unit: "wq_feeding",
      value: FEEDING_DEFAULT,
      rationale: "Fôring i hovedsak ivaretatt (sjablong)",
    },
  ];

  return { formulaVersion: FORMULA_VERSIONS.welfareRubric, subscores };
}
