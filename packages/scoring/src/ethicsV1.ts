import { Score, type Ingredient, type ScoreExplanation, type ScoreFactor } from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import { isWelfareApplicableCategory, type WelfareScoreV1Result } from "./welfareV1";

/**
 * Etikkskår for én ingrediens, versjon `ethics@1.0.0`.
 *
 * Implementerer den GODKJENTE målmetodikken (se docs/scoring/ethics-1.0.0.md og ADR 0035):
 * et vektet GEOMETRISK middel av ferdige delskårer – ikke et naivt gjennomsnitt – slik at én svært
 * dårlig dimensjon trekker etikken kraftig ned. Eksponentene er vedtatt av repo-eier:
 *
 *   Med dyrevelferd:   Etikk = 100 × (Helse/100)^0.30 × (Miljø/100)^0.35 × (Dyrevelferd/100)^0.35
 *   Uten (planter):    Etikk = 100 × (Helse/100)^0.50 × (Miljø/100)^0.50
 *
 * Veto-/cap-regler (vedtatt): Dyrevelferd < 20 → tak 25; Miljø < 15 → tak 30. Kritiske
 * velferdsflagg gir i tillegg en eksplisitt etisk veto-markør (for skeptiker-/publiserings-gate),
 * selv om tallene ellers ser pene ut.
 *
 * Funksjonen henter INGEN nye kilder og gjør ingen egne målinger – kun sammenstilling av
 * `health@1.0.0`, `environment@1.0.0` og `welfare@1.0.0` (eller `not_applicable`).
 * Confidence er geometrisk middel av delskårenes confidence med samme eksponenter, slik at det
 * laveste leddet veier tungt.
 */

const SCORE_FLOOR = 1;
const SCORE_CEIL = 100;

/** Vedtatte eksponenter med dyrevelferd (summerer til 1). */
const EXP_WITH_WELFARE = { health: 0.3, environment: 0.35, welfare: 0.35 } as const;
/** Vedtatte eksponenter uten dyrevelferd (planteingredienser). */
const EXP_WITHOUT_WELFARE = { health: 0.5, environment: 0.5 } as const;

/** Cap-regler: lav delskår setter tak på etikkskåren. */
const WELFARE_CAP_THRESHOLD = 20;
const WELFARE_CAP_VALUE = 25;
const ENVIRONMENT_CAP_THRESHOLD = 15;
const ENVIRONMENT_CAP_VALUE = 30;

/** Beskriver inndata-kontrakten formelen brukte (for reproduserbarhet via `dataVersion`). */
const ETHICS_V1_DATA_VERSION = "ethics-composition@1.0.0";

export interface EthicsScoreV1Input {
  ingredient: Ingredient;
  /** Ferdig helseskår for ingrediensen (forventet `health@1.0.0`). */
  health: Score;
  /** Ferdig miljøskår for ingrediensen (forventet `environment@1.0.0`). */
  environment: Score;
  /** Dyrevelferdsresultat: skår eller `not_applicable` (planter). */
  welfare: WelfareScoreV1Result;
}

export interface EthicsScoreV1Options {
  /** Overstyr beregningstidspunktet (determinisme i tester). Default er faktisk tidspunkt. */
  computedAt?: string;
}

export interface EthicsScoreV1Result {
  score: Score;
  /** Etisk veto-markør: kritiske funn skal ikke skjules bak pene snitt (publiserings-gate). */
  veto: boolean;
  vetoReasons: string[];
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/** Ren komposisjon av etikkverdien (delt med oppskriftsnivået): geometri + caps. */
export function composeEthics(args: {
  healthValue: number;
  environmentValue: number;
  /** null = dyrevelferd ikke aktuelt (planteformelen 0.50/0.50 brukes). */
  welfareValue: number | null;
  healthConfidence: number;
  environmentConfidence: number;
  welfareConfidence: number | null;
}): { value: number; confidence: number; caps: string[]; formulaText: string } {
  const h = clamp(args.healthValue, SCORE_FLOOR, SCORE_CEIL) / 100;
  const m = clamp(args.environmentValue, SCORE_FLOOR, SCORE_CEIL) / 100;
  let raw: number;
  let confidence: number;
  let formulaText: string;
  if (args.welfareValue !== null) {
    const v = clamp(args.welfareValue, SCORE_FLOOR, SCORE_CEIL) / 100;
    raw =
      100 *
      Math.pow(h, EXP_WITH_WELFARE.health) *
      Math.pow(m, EXP_WITH_WELFARE.environment) *
      Math.pow(v, EXP_WITH_WELFARE.welfare);
    confidence =
      Math.pow(args.healthConfidence, EXP_WITH_WELFARE.health) *
      Math.pow(args.environmentConfidence, EXP_WITH_WELFARE.environment) *
      Math.pow(args.welfareConfidence ?? 0, EXP_WITH_WELFARE.welfare);
    formulaText = "100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35";
  } else {
    raw =
      100 * Math.pow(h, EXP_WITHOUT_WELFARE.health) * Math.pow(m, EXP_WITHOUT_WELFARE.environment);
    confidence =
      Math.pow(args.healthConfidence, EXP_WITHOUT_WELFARE.health) *
      Math.pow(args.environmentConfidence, EXP_WITHOUT_WELFARE.environment);
    formulaText = "100 × (Helse/100)^0,50 × (Miljø/100)^0,50";
  }
  const caps: string[] = [];
  let value = raw;
  if (args.welfareValue !== null && args.welfareValue < WELFARE_CAP_THRESHOLD) {
    value = Math.min(value, WELFARE_CAP_VALUE);
    caps.push(
      `Dyrevelferd ${args.welfareValue.toFixed(1)} < ${WELFARE_CAP_THRESHOLD} → tak ${WELFARE_CAP_VALUE}.`,
    );
  }
  if (args.environmentValue < ENVIRONMENT_CAP_THRESHOLD) {
    value = Math.min(value, ENVIRONMENT_CAP_VALUE);
    caps.push(
      `Miljø ${args.environmentValue.toFixed(1)} < ${ENVIRONMENT_CAP_THRESHOLD} → tak ${ENVIRONMENT_CAP_VALUE}.`,
    );
  }
  return {
    value: clamp(value, SCORE_FLOOR, SCORE_CEIL),
    confidence: clamp(confidence, 0, 1),
    caps,
    formulaText,
  };
}

function assertComponent(score: Score, expectedDimension: string, ingredientId: string): void {
  if (score.dimension !== expectedDimension) {
    throw new Error(
      `ethicsScoreV1: forventet delskår med dimension="${expectedDimension}", fikk "${score.dimension}".`,
    );
  }
  if (score.subjectType !== "ingredient" || score.subjectId !== ingredientId) {
    throw new Error(
      `ethicsScoreV1: delskåren (${score.dimension}) gjelder ${score.subjectType}/${score.subjectId}, ikke ingrediensen ${ingredientId}.`,
    );
  }
}

/**
 * Beregner `ethics@1.0.0` ved å sammenstille ferdige delskårer. Kaster på kontraktsbrudd
 * (feil dimensjon/subjekt) – det er programmeringsfeil, ikke datamangel.
 */
export function ethicsScoreV1(
  input: EthicsScoreV1Input,
  options: EthicsScoreV1Options = {},
): EthicsScoreV1Result {
  const { ingredient, health, environment, welfare } = input;
  assertComponent(health, "health", ingredient.id);
  assertComponent(environment, "environment", ingredient.id);
  if (welfare.applicable) {
    assertComponent(welfare.score, "welfare", ingredient.id);
  } else if (isWelfareApplicableCategory(ingredient.category)) {
    // Animalsk ingrediens UTEN velferdsskår skal aldri stille få den mildere planteformelen –
    // det ville omgått velferds-cap og veto. Manglende/feilet velferdsskåring er kontraktsbrudd.
    throw new Error(
      `ethicsScoreV1: ingrediensen (kategori «${ingredient.category}») krever dyrevelferdsskår; not_applicable gjelder kun ikke-animalske kategorier.`,
    );
  }

  const withWelfare = welfare.applicable;
  const exponents = withWelfare ? EXP_WITH_WELFARE : EXP_WITHOUT_WELFARE;

  // Delt komposisjon (geometri + caps + confidence) – samme som oppskriftsnivået.
  const composed = composeEthics({
    healthValue: health.value,
    environmentValue: environment.value,
    welfareValue: withWelfare ? welfare.score.value : null,
    healthConfidence: health.confidence,
    environmentConfidence: environment.confidence,
    welfareConfidence: withWelfare ? welfare.score.confidence : null,
  });
  const { value, confidence, caps, formulaText } = composed;

  // Etisk veto-markør: kritiske velferdsflagg skal aldri skjules bak pene snitt.
  const vetoReasons = welfare.applicable ? [...welfare.criticalFlags] : [];
  const veto = vetoReasons.length > 0;

  const factors: ScoreFactor[] = [
    {
      label: "Helse",
      contribution: health.value,
      weight: exponents.health,
      evidenceIds: [],
      note: `Delskår ${health.value.toFixed(1)}/100 (${health.formulaVersion}), eksponent ${exponents.health}`,
    },
    {
      label: "Miljø",
      contribution: environment.value,
      weight: exponents.environment,
      evidenceIds: [],
      note: `Delskår ${environment.value.toFixed(1)}/100 (${environment.formulaVersion}), eksponent ${exponents.environment}`,
    },
  ];
  if (withWelfare) {
    factors.push({
      label: "Dyrevelferd",
      contribution: welfare.score.value,
      weight: 0.35,
      evidenceIds: [],
      note: `Delskår ${welfare.score.value.toFixed(1)}/100 (${welfare.score.formulaVersion}), eksponent 0.35`,
    });
  }

  const caveats: string[] = [
    `Sammenstilling av ferdige delskårer med vedtatt formel: ${formulaText}.`,
  ];
  if (!withWelfare) {
    caveats.push(`Dyrevelferd ikke aktuelt: ${welfare.applicable === false ? welfare.reason : ""}`);
  }
  for (const cap of caps) caveats.push(`Tak slått inn: ${cap}`);
  if (veto) {
    caveats.push(
      `ETISK VETO: ${vetoReasons.length} kritisk(e) velferdsfunn – skal vurderes manuelt før publisering.`,
    );
    for (const reason of vetoReasons) caveats.push(`Veto-grunn: ${reason}`);
  }
  const componentCaveat = [health, environment, ...(withWelfare ? [welfare.score] : [])]
    .filter((s) => s.confidence === 0)
    .map((s) => s.dimension);
  if (componentCaveat.length > 0) {
    caveats.push(
      `Vi mangler sikre data for ${componentCaveat.join(", ")}, så hele den etiske vurderingen er usikker.`,
    );
  }

  const isExampleData =
    ingredient.isExampleData ||
    health.isExampleData ||
    environment.isExampleData ||
    (withWelfare && welfare.score.isExampleData);
  if (isExampleData) {
    caveats.push("Eksempeldata – ikke en reell vurdering.");
  }

  const explanation: ScoreExplanation = {
    summary: withWelfare
      ? `Etikkskår (ethics@1.0.0): geometrisk middel av helse/miljø/dyrevelferd${caps.length > 0 ? ", med cap" : ""}${veto ? ", med etisk veto" : ""}.`
      : `Etikkskår (ethics@1.0.0): geometrisk middel av helse/miljø (dyrevelferd ikke aktuelt)${caps.length > 0 ? ", med cap" : ""}.`,
    factors,
    // Etikk gjør ingen egne målinger; bevis ligger hos delskårene.
    evidenceIds: [],
    caveats,
  };

  const score = Score.parse({
    subjectType: "ingredient",
    subjectId: ingredient.id,
    dimension: "ethics",
    basis: "unspecified",
    value,
    confidence,
    formulaVersion: FORMULA_VERSIONS.ethicsV1,
    dataVersion: ETHICS_V1_DATA_VERSION,
    computedAt: options.computedAt ?? new Date().toISOString(),
    explanation,
    isExampleData,
  });

  return { score, veto, vetoReasons };
}
