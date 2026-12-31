import {
  Score,
  isWelfareRelevant,
  type EvidenceItem,
  type ScoreExplanation,
  type ScoreFactor,
} from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import type { IngredientScoringInput } from "./types";
import { calorieWeightedWelfare, WELFARE_POLICY, type WelfarePolicy } from "./welfarePolicy";
import type { WqUnit } from "./welfareRubric";

/**
 * Dyrevelferdsskår for én ingrediens, versjon `welfare@1.0.0`.
 *
 * Implementerer den GODKJENTE målmetodikken (se docs/scoring/welfare-1.0.0.md og ADR 0034):
 * Welfare Quality-strukturen med fem vektede delskårer. Gjelder kun ingredienser med direkte
 * animalsk produksjon; planteingredienser får `not_applicable` (indirekte naturpåvirkning fanges
 * av miljøskåren).
 *
 *   Delskår                  Vekt   Bevisenhet (verdi i [0, 100], basis `absolute`)
 *   -----------------------  -----  -----------------------------------------------
 *   God fôring                15    wq_feeding
 *   Godt miljø                20    wq_environment
 *   God helse                 30    wq_health
 *   Hensiktsmessig atferd     20    wq_behaviour
 *   Håndtering og slakt       15    wq_slaughter
 *
 * STRENG MODELL FOR FISK (`fisk_skalldyr`): manglende delskår antas LAV (20), ikke nøytral –
 * oppdrettsfisk skal ikke få moderat gode skårer uten arts- og systemspesifikke data. Antakelsene
 * teller ikke i confidence (de er ikke bevis). For øvrige animalske kategorier er manglende delskår
 * «ikke tilgjengelig» med re-normalisering, som i health/environment@1.0.0.
 *
 * SCENARIOER: Flere bevis per delskår tolkes som scenarioer (f.eks. ulike produksjonssystemer);
 * det KONSERVATIVE (laveste velferds-) scenarioet publiseres, spennet vises, og samsvar inngår i
 * confidence. Delskårer under kritisk terskel gir kritiske velferdsflagg som mater etikk-vetoet. Har
 * repo-eier godtatt funnet (`acceptedCriticalFinding`), får leseren en merknad under skåren i stedet.
 * Ingen velferdspåstand uten kildebelagt `EvidenceItem`.
 */

const SCORE_FLOOR = 1;
const SCORE_CEIL = 100;

/** Nominelle vekter for de fem Welfare Quality-delskårene (summerer til 100). Vedtatt. */
const SUBSCORE_WEIGHTS = {
  feeding: 15,
  environment: 20,
  health: 30,
  behaviour: 20,
  slaughter: 15,
} as const;

/** Kritisk terskel: delskår under dette gir kritisk velferdsflagg (mater etikk-veto). */
export const WELFARE_CRITICAL_THRESHOLD = 20;

/** Streng antakelse for manglende fiskedata: lav, ikke nøytral. */
const FISH_STRICT_DEFAULT = 20;

/** Beskriver inndata-kontrakten formelen brukte (for reproduserbarhet via `dataVersion`). */
const WELFARE_V1_DATA_VERSION = "welfare-quality@1.0.0";

const SUBSCORE_DEFS = [
  { key: "feeding", label: "God fôring", unit: "wq_feeding" },
  { key: "environment", label: "Godt miljø", unit: "wq_environment" },
  { key: "health", label: "God helse", unit: "wq_health" },
  { key: "behaviour", label: "Hensiktsmessig atferd", unit: "wq_behaviour" },
  { key: "slaughter", label: "Håndtering og slakt", unit: "wq_slaughter" },
] as const;
type WelfareUnit = (typeof SUBSCORE_DEFS)[number]["unit"];

interface ObservationHit {
  value: number;
  evidenceId: string;
  confidence: number;
  /** Merknaden leseren ser i stedet for et veto, når funnet er vurdert og godtatt. */
  acceptedNotice?: string;
}

interface SubscoreObservations {
  hits: ObservationHit[];
  /** Konservativ (laveste velferds-) observasjon – grunnlag for publisert delskår. */
  conservative: ObservationHit;
  /** min/maks-forhold som samsvarsmål i [0, 1]; 1 = observasjonene er enige. */
  agreement: number;
}

export interface WelfareScoreV1Options {
  /** Overstyr beregningstidspunktet (determinisme i tester). Default er faktisk tidspunkt. */
  computedAt?: string;
  /** Overstyr de vedtatte valgene for sammensatte varer (sammenligning av alternativer i tester). */
  policy?: WelfarePolicy;
}

/** Den animalske delen av en sammensatt vare, når bare den teller (#756). */
export interface CompositeWelfarePart {
  /** Dyrets egen velferdsskår, før planteråvarene er regnet med. */
  animalValue: number;
  /** Andelen av varens kalorier som kommer fra dyret. */
  animalCalorieShare: number;
  /** Merknaden leseren ser, f.eks. «Bare eggeplommen i majonesen teller som animalsk.» */
  notice: string;
}

/** Resultat: enten en velferdsskår, eller `not_applicable` for ikke-animalske ingredienser. */
export type WelfareScoreV1Result =
  | {
      applicable: true;
      score: Score;
      /** Kritiske velferdsflagg (delskår < terskel, ikke godtatt av repo-eier) – mater etikk-vetoet. */
      criticalFlags: string[];
      /** Satt når bare den animalske delen av en sammensatt vare teller. */
      composite?: CompositeWelfarePart;
    }
  | { applicable: false; reason: string };

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/**
 * Leser velferdsbevis: subjekt = denne ingrediensen, dimensjon `welfare`, basis `absolute`,
 * `wq_*`-enhet med verdi i [0, 100]. Alle treff per enhet beholdes som scenarioer.
 */
function selectObservations(input: IngredientScoringInput): Map<WelfareUnit, SubscoreObservations> {
  const byUnit = new Map<WelfareUnit, ObservationHit[]>();
  for (const evidence of input.evidence) {
    if (!isScorableWelfareEvidence(evidence, input.ingredient.id)) continue;
    const unit = evidence.valueUnit as WelfareUnit;
    const list = byUnit.get(unit) ?? [];
    list.push({
      value: clamp(evidence.value, 0, 100),
      evidenceId: evidence.id,
      confidence: evidence.confidence,
      acceptedNotice: evidence.acceptedCriticalFinding?.notice,
    });
    byUnit.set(unit, list);
  }
  const result = new Map<WelfareUnit, SubscoreObservations>();
  for (const [unit, hits] of byUnit) {
    hits.sort((a, b) => a.value - b.value);
    const worst = hits[0]!.value; // lavest velferd = verst
    const best = hits[hits.length - 1]!.value;
    const agreement = hits.length <= 1 || best === 0 ? 1 : clamp(worst / best, 0, 1);
    result.set(unit, { hits, conservative: hits[0]!, agreement });
  }
  return result;
}

/**
 * Beregner `welfare@1.0.0` for én ingrediens, eller `not_applicable` for ikke-animalske.
 * Kaster ikke på manglende data – da blir dekning/confidence lav (og verdien lav for fisk).
 */
export function welfareScoreV1(
  input: IngredientScoringInput,
  options: WelfareScoreV1Options = {},
): WelfareScoreV1Result {
  const { ingredient } = input;

  if (!isWelfareRelevant(ingredient)) {
    return {
      applicable: false,
      reason: `Ingrediensen er ikke animalsk; indirekte naturpåvirkning fanges av miljøskåren.`,
    };
  }

  const observations = selectObservations(input);
  const isFish = ingredient.category === "fisk_skalldyr";

  const factors: ScoreFactor[] = [];
  const usedEvidenceIds: string[] = [];
  const allConfidences: number[] = [];
  const agreements: number[] = [];
  const criticalFlags: string[] = [];
  const notices: string[] = [];
  const caveats: string[] = [];

  // Dekning teller bare delskårer med faktiske bevis. For fisk får manglende delskårer en streng
  // lav antakelse i VERDIEN, men bidrar ikke til dekning/confidence (antakelser er ikke bevis).
  let evidencedWeight = 0;
  for (const def of SUBSCORE_DEFS) {
    if (observations.has(def.unit)) evidencedWeight += SUBSCORE_WEIGHTS[def.key];
  }

  // For fisk teller alle delskårer i verdien (bevis eller streng antakelse); ellers re-normaliseres
  // over delskårene med bevis, som i health/environment@1.0.0.
  const valueWeight = isFish ? 100 : evidencedWeight;

  let weightedSum = 0;
  let hasScenarioSpread = false;
  let usedStrictDefault = false;

  for (const def of SUBSCORE_DEFS) {
    const weight = SUBSCORE_WEIGHTS[def.key];
    const obs = observations.get(def.unit);

    if (!obs) {
      if (isFish) {
        // Streng modell: manglende fiskedata antas lav, ikke nøytral.
        usedStrictDefault = true;
        const share = weight / valueWeight;
        const contribution = share * FISH_STRICT_DEFAULT;
        weightedSum += contribution;
        factors.push({
          label: def.label,
          contribution,
          weight: weight / 100,
          evidenceIds: [],
          note: `Mangler bevis (${def.unit}); streng modell for fisk antar lav velferd (${FISH_STRICT_DEFAULT}/100)`,
        });
        caveats.push(
          `${def.label}: vi mangler data, så for fisk antar vi forsiktig at det er dårlig (føre-var).`,
        );
      } else {
        factors.push({
          label: def.label,
          contribution: 0,
          weight: weight / 100,
          evidenceIds: [],
          note: `Ikke tilgjengelig: mangler bevis (${def.unit}).`,
        });
        caveats.push(`${def.label}: vi mangler data for dette, så det er holdt utenfor.`);
      }
      continue;
    }

    const value = obs.conservative.value;
    const share = valueWeight > 0 ? weight / valueWeight : 0;
    const contribution = share * value;
    weightedSum += contribution;
    usedEvidenceIds.push(...obs.hits.map((h) => h.evidenceId));
    allConfidences.push(...obs.hits.map((h) => h.confidence));
    agreements.push(obs.agreement);
    if (obs.agreement < 1) hasScenarioSpread = true;
    if (value < WELFARE_CRITICAL_THRESHOLD) {
      const { acceptedNotice } = obs.conservative;
      if (acceptedNotice !== undefined) notices.push(acceptedNotice);
      else
        criticalFlags.push(
          `${def.label}: ${value}/100 er under kritisk terskel (${WELFARE_CRITICAL_THRESHOLD}).`,
        );
    }
    const parts = [`${value}/100 (konservativt)`];
    if (obs.hits.length > 1) {
      parts.push(
        `${obs.hits.length} observasjoner (spenn ${obs.conservative.value}–${obs.hits[obs.hits.length - 1]!.value}); laveste brukt`,
      );
    }
    factors.push({
      label: def.label,
      contribution,
      weight: weight / 100,
      evidenceIds: obs.hits.map((h) => h.evidenceId),
      note: `Delskår ${parts.join("; ")}; andel ${(share * 100).toFixed(0)} %`,
    });
  }

  const animalValue = valueWeight > 0 ? clamp(weightedSum, SCORE_FLOOR, SCORE_CEIL) : SCORE_FLOOR;

  // Sammensatt vare med dokumentert animalsk andel (#756): resten av kaloriene er planter, og de to delene
  // veies som linjene i en rett (`welfare-recipe`), så skåren blir den samme om varen lages fra bunnen.
  const shareEvidence =
    (options.policy ?? WELFARE_POLICY).compositeCounts === "animal_part" && evidencedWeight > 0
      ? input.evidence.find((ev) => isAnimalCalorieShareEvidence(ev, ingredient.id))
      : undefined;
  const composite: CompositeWelfarePart | undefined = shareEvidence && {
    animalValue,
    animalCalorieShare: shareEvidence.value!,
    notice: shareEvidence.claim,
  };
  const value = composite
    ? calorieWeightedWelfare([
        { calories: 1 - composite.animalCalorieShare, welfare: SCORE_CEIL },
        { calories: composite.animalCalorieShare, welfare: animalValue },
      ])!
    : animalValue;
  if (composite) notices.push(composite.notice);
  if (shareEvidence) {
    usedEvidenceIds.push(shareEvidence.id);
    if (shareEvidence.notes) caveats.push(shareEvidence.notes);
  }

  // Confidence etter rubrikken: dekning (kun bevislagt vekt) × kildekvalitet × samsvar.
  const coverage = evidencedWeight / 100;
  const avgEvidenceConfidence =
    allConfidences.length === 0
      ? 0
      : allConfidences.reduce((sum, c) => sum + c, 0) / allConfidences.length;
  const avgAgreement =
    agreements.length === 0 ? 0 : agreements.reduce((sum, a) => sum + a, 0) / agreements.length;
  const animalConfidence = clamp(coverage * avgEvidenceConfidence * avgAgreement, 0, 1);
  const confidence = Math.min(animalConfidence, shareEvidence?.confidence ?? 1);

  if (evidencedWeight === 0) {
    caveats.push(
      isFish
        ? "Ingen velferdsdata funnet – streng lav antakelse for fisk, confidence 0."
        : "Ingen velferdsdata funnet – verdien er en nedre grense, ikke en vurdering.",
    );
  } else if (coverage < 1) {
    caveats.push(`Lav dekning: ${evidencedWeight} av 100 vektpoeng har bevis.`);
  }
  if (usedStrictDefault) {
    caveats.push(
      "Streng modell for fisk: når vi mangler data antar vi heller dårlig enn nøytral velferd (føre-var).",
    );
  }
  if (hasScenarioSpread) {
    caveats.push(
      "Kildene spriker (ulike produksjonssystemer), så vi har brukt det mest konservativt (forsiktige) anslaget. Det senker sikkerheten.",
    );
  }
  if (criticalFlags.length > 0) {
    caveats.push(`Kritiske velferdsflagg: ${criticalFlags.length} delskår under terskel.`);
  }
  if (ingredient.isExampleData) {
    caveats.push("Eksempeldata – ikke en reell vurdering.");
  }

  const explanation: ScoreExplanation = {
    summary: composite
      ? `Dyrevelferdsskår (${FORMULA_VERSIONS.welfareCompositeV1}): dyret får ${animalValue.toFixed(1)}/100 og står ` +
        `for ${(composite.animalCalorieShare * 100).toFixed(1)} % av kaloriene. Resten er planter.`
      : `Dyrevelferdsskår (welfare@1.0.0, Welfare Quality) fra ${evidencedWeight} av 100 vektpoeng med bevis.`,
    factors,
    evidenceIds: usedEvidenceIds,
    caveats,
    ...(notices.length > 0 ? { notices } : {}),
  };

  const score = Score.parse({
    subjectType: "ingredient",
    subjectId: ingredient.id,
    dimension: "welfare",
    basis: "unspecified",
    value,
    confidence,
    formulaVersion: composite ? FORMULA_VERSIONS.welfareCompositeV1 : FORMULA_VERSIONS.welfareV1,
    dataVersion: WELFARE_V1_DATA_VERSION,
    computedAt: options.computedAt ?? new Date().toISOString(),
    explanation,
    isExampleData: ingredient.isExampleData,
  });

  return { applicable: true, score, criticalFlags, ...(composite ? { composite } : {}) };
}

/** `welfare@1.0.0`-verdien for et fullt sett delskårer fra en rubrikk, uten bevis rundt. */
export function welfareValueOfSubscores(
  subscores: readonly { unit: WqUnit; value: number }[],
): number {
  const byUnit = new Map(subscores.map((row) => [row.unit, row.value] as const));
  let weightedSum = 0;
  let weight = 0;
  for (const def of SUBSCORE_DEFS) {
    const value = byUnit.get(def.unit);
    if (value === undefined) continue;
    weightedSum += SUBSCORE_WEIGHTS[def.key] * value;
    weight += SUBSCORE_WEIGHTS[def.key];
  }
  if (weight === 0) throw new Error("Rubrikken har ingen delskårer.");
  return clamp(weightedSum / weight, SCORE_FLOOR, SCORE_CEIL);
}

/** Dokumentert animalsk andel av kaloriene i en sammensatt vare, i ⟨0, 1]. */
function isAnimalCalorieShareEvidence(evidence: EvidenceItem, ingredientId: string): boolean {
  return (
    evidence.subjectType === "ingredient" &&
    evidence.subjectId === ingredientId &&
    evidence.dimension === "welfare" &&
    evidence.valueBasis === "absolute" &&
    evidence.valueUnit === "animal_calorie_share" &&
    evidence.value !== undefined &&
    evidence.value > 0 &&
    evidence.value <= 1
  );
}

/** wq_*-enhetene `welfare@1.0.0` faktisk skårer på. */
const WELFARE_SUBSCORE_UNITS: ReadonlySet<string> = new Set(SUBSCORE_DEFS.map((def) => def.unit));

/**
 * Er bevis-elementet en SKÅRBAR velferdsobservasjon for ingrediensen? Samme krav som `welfareScoreV1`
 * faktisk bruker: subjekt = ingrediensen, dimensjon `welfare`, basis `absolute`, numerisk verdi og en
 * `wq_*`-enhet. Eksportert så pipelinen kan avgjøre «mangler velferdsdata» konsistent med skåringen –
 * et beskrivende/ikke-skårbart bevis teller IKKE som dekning (ellers kunne et velferdshull bli skjult
 * mens den publiserte skåren fortsatt mangler brukbar velferd).
 */
export function isScorableWelfareEvidence(
  evidence: EvidenceItem,
  ingredientId: string,
): evidence is EvidenceItem & { value: number; valueUnit: NonNullable<EvidenceItem["valueUnit"]> } {
  return (
    evidence.subjectType === "ingredient" &&
    evidence.subjectId === ingredientId &&
    evidence.dimension === "welfare" &&
    evidence.valueBasis === "absolute" &&
    evidence.value !== undefined &&
    evidence.valueUnit !== undefined &&
    WELFARE_SUBSCORE_UNITS.has(evidence.valueUnit)
  );
}
