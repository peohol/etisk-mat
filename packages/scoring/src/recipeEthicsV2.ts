import { Score, type ScoreFactor } from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import { clamp, MISSING_DATA_CAVEAT, SCORE_CEIL, SCORE_FLOOR } from "./recipeAggregateCommon";
import type { RecipeWelfareV2Result } from "./recipeWelfareV2";

/**
 * Rettens etikkskår `ethics-recipe@2.0.0` – FELLES formel for ALLE oppskrifter (ADR 0175).
 *
 * Alle oppskrifter bruker samme vektede geometriske middel av helse/miljø/dyrevelferd:
 *
 *   E = 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35
 *
 * Også veganske retter bruker denne. For dem er dyrevelferd = 100, så velferdsleddet blir 1. Den gamle
 * planteformelen (0,50/0,50 uten dyrevelferd) brukes IKKE lenger på oppskriftsnivå. Har en animalsk rett
 * UVURDERT dyrevelferd (mangler velferds-/kaloridata), får den INGEN endelig etikkskår – orkestratoren
 * returnerer `null` med forklaring i stedet for å falle tilbake på planteformelen.
 *
 * Denne funksjonen er BEVISST atskilt fra ingrediensnivåets `composeEthics` (ethics@1.0.0), som fortsatt
 * har en plantegren (0,50/0,50) for planteingredienser. Ingen delt standardparameter kan derfor ved et
 * uhell bruke feil formel på feil nivå.
 *
 * Cap-/veto-regler er videreført: dyrevelferd < 20 → tak 25; miljø < 15 → tak 30; kritiske velferdsflagg
 * gir en etisk veto knyttet til de relevante ingrediens-id-ene.
 */

/** Vedtatte eksponenter (ADR 0175) – summerer til 1; brukes for ALLE oppskrifter. */
export const ETHICS_RECIPE_V2_EXPONENTS = {
  health: 0.3,
  environment: 0.35,
  welfare: 0.35,
} as const;

const WELFARE_CAP_THRESHOLD = 20;
const WELFARE_CAP_VALUE = 25;
const ENVIRONMENT_CAP_THRESHOLD = 15;
const ENVIRONMENT_CAP_VALUE = 30;

const ETHICS_RECIPE_V2_DATA_VERSION = "ethics-recipe-composition@2.0.0";
const ETHICS_RECIPE_V2_FORMULA_TEXT =
  "100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35";

/**
 * Ren komposisjon av rettens etikkverdi: geometri (0,30/0,35/0,35) + caps. Dyrevelferd er ALLTID med
 * (vegansk = 100). Ingen plantegren.
 */
export function composeRecipeEthicsV2(args: {
  healthValue: number;
  environmentValue: number;
  welfareValue: number;
  healthConfidence: number;
  environmentConfidence: number;
  welfareConfidence: number;
}): { value: number; confidence: number; caps: string[]; formulaText: string } {
  const h = clamp(args.healthValue, SCORE_FLOOR, SCORE_CEIL) / 100;
  const m = clamp(args.environmentValue, SCORE_FLOOR, SCORE_CEIL) / 100;
  const v = clamp(args.welfareValue, SCORE_FLOOR, SCORE_CEIL) / 100;
  const raw =
    100 *
    Math.pow(h, ETHICS_RECIPE_V2_EXPONENTS.health) *
    Math.pow(m, ETHICS_RECIPE_V2_EXPONENTS.environment) *
    Math.pow(v, ETHICS_RECIPE_V2_EXPONENTS.welfare);
  const confidence = clamp(
    Math.pow(args.healthConfidence, ETHICS_RECIPE_V2_EXPONENTS.health) *
      Math.pow(args.environmentConfidence, ETHICS_RECIPE_V2_EXPONENTS.environment) *
      Math.pow(args.welfareConfidence, ETHICS_RECIPE_V2_EXPONENTS.welfare),
    0,
    1,
  );
  const caps: string[] = [];
  let value = raw;
  if (args.welfareValue < WELFARE_CAP_THRESHOLD) {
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
    confidence,
    caps,
    formulaText: ETHICS_RECIPE_V2_FORMULA_TEXT,
  };
}

/** Assessed-variantene av velferdsresultatet (vegansk eller animalsk) – de eneste som gir etikkskår. */
type AssessedWelfare = Extract<RecipeWelfareV2Result, { assessed: true }>;

/**
 * Bygger rettens `ethics-recipe@2.0.0`-skår. Kalles KUN når rettens helse, miljø OG dyrevelferd er
 * vurdert (vegansk eller animalsk) – orkestratoren returnerer `null` ellers.
 */
export function recipeEthicsScoreV2(input: {
  recipeId: string;
  recipeIsExampleData: boolean;
  health: Score;
  environment: Score;
  welfare: AssessedWelfare;
  massCaveats: string[];
  computedAt: string;
}): Score {
  const { recipeId, health, environment, welfare, computedAt } = input;
  const composed = composeRecipeEthicsV2({
    healthValue: health.value,
    environmentValue: environment.value,
    welfareValue: welfare.score.value,
    healthConfidence: health.confidence,
    environmentConfidence: environment.confidence,
    welfareConfidence: welfare.score.confidence,
  });

  const caveats = [
    `Sammenstilling av rettens delskårer med vedtatt formel: ${composed.formulaText}.`,
    MISSING_DATA_CAVEAT,
    ...input.massCaveats,
  ];
  if (welfare.kind === "vegan") {
    caveats.push(
      "Ingen vesentlig animalsk andel: dyrevelferd = 100, så velferdsleddet i etikkformelen blir 1 (ingen velferds-cap).",
    );
  }
  for (const cap of composed.caps) caveats.push(`Cap utløst: ${cap}`);
  if (welfare.criticalFlags.length > 0) {
    caveats.push(
      `ETISK VETO: ${welfare.criticalFlags.length} kritisk(e) velferdsfunn – se publiserings-gaten.`,
    );
  }

  // Faktorene viser ALLTID de vedtatte eksponentene (0,30/0,35/0,35), også for veganske retter.
  const factors: ScoreFactor[] = [
    {
      label: "Helse (rett)",
      contribution: health.value,
      value: health.value,
      weight: ETHICS_RECIPE_V2_EXPONENTS.health,
      evidenceIds: [],
      note: `${health.value.toFixed(1)}/100 (${health.formulaVersion}), eksponent ${ETHICS_RECIPE_V2_EXPONENTS.health}`,
    },
    {
      label: "Miljø (rett)",
      contribution: environment.value,
      value: environment.value,
      weight: ETHICS_RECIPE_V2_EXPONENTS.environment,
      evidenceIds: [],
      note: `${environment.value.toFixed(1)}/100 (${environment.formulaVersion}), eksponent ${ETHICS_RECIPE_V2_EXPONENTS.environment}`,
    },
    {
      label: "Dyrevelferd (rett)",
      contribution: welfare.score.value,
      value: welfare.score.value,
      weight: ETHICS_RECIPE_V2_EXPONENTS.welfare,
      evidenceIds: [],
      note: `${welfare.score.value.toFixed(1)}/100 (${welfare.score.formulaVersion}), eksponent ${ETHICS_RECIPE_V2_EXPONENTS.welfare}`,
    },
  ];

  const isExampleData =
    input.recipeIsExampleData ||
    health.isExampleData ||
    environment.isExampleData ||
    welfare.score.isExampleData;
  if (isExampleData) caveats.push("Eksempeldata – ikke en reell vurdering.");

  return Score.parse({
    subjectType: "recipe",
    subjectId: recipeId,
    dimension: "ethics",
    basis: "unspecified",
    value: composed.value,
    confidence: composed.confidence,
    formulaVersion: FORMULA_VERSIONS.ethicsRecipeV2,
    dataVersion: ETHICS_RECIPE_V2_DATA_VERSION,
    computedAt,
    explanation: {
      summary: `Rettens etikkskår (ethics-recipe@2.0.0): vektet geometrisk middel av helse/miljø/dyrevelferd (0,30/0,35/0,35)${composed.caps.length > 0 ? ", med cap" : ""}${welfare.criticalFlags.length > 0 ? ", med etisk veto" : ""}.`,
      factors,
      evidenceIds: [],
      caveats,
      // Merknadene om dyrevelferden gjelder også etikken, som regnes av den.
      ...(welfare.score.explanation.notices ? { notices: welfare.score.explanation.notices } : {}),
    },
    isExampleData,
  });
}
