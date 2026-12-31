import {
  Score,
  animalOriginOf,
  isPartlyAnimal,
  isWelfareRelevant,
  type EvidenceItem,
  type Ingredient,
  type ScoreFactor,
} from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import { isScorableWelfareEvidence, welfareScoreV1, type CompositeWelfarePart } from "./welfareV1";
import {
  calorieWeightedWelfare,
  WELFARE_POLICY,
  welfareQuality,
  type WelfarePolicy,
} from "./welfarePolicy";
import {
  resolveWelfareGap,
  unknownAnimalShareNotice,
  welfareGapNotices,
  type WelfareCaloriePart,
  type WelfareGapResolution,
} from "./welfareGap";
import { clamp, MISSING_DATA_CAVEAT, SCORE_CEIL } from "./recipeAggregateCommon";

/**
 * Rettens dyrevelferdsskår `welfare-recipe@2.1.0` – KALORIVEKTET POTENSMIDDEL (ADR 0175).
 *
 * Erstatter den massevektede `welfare-recipe@1.1.0`, som normaliserte bare over animalske ingredienser
 * og derfor ikke lot en liten animalsk andel av en ellers plantebasert rett slå riktig ut. Den nye
 * modellen måler en NORMALISERT egenskap ved retten (ikke absolutt total skade):
 *
 *   For hver linje i:  cᵢ = kaloribidraget (masse_g/100 × kcal/100 g).
 *   Plantelinjer:      qᵢ = 1.
 *   Animalske linjer:  qᵢ = √(vᵢ/100),  der vᵢ ∈ [0,100] er ingrediensens `welfare@1.0.0`-skår.
 *
 *   V = 100 · ( Σ cᵢ·qᵢ / Σ cᵢ )²                              (potensmiddel med r = 0,5)
 *     = 100 · ( p₀ + Σⱼ pⱼ·√(vⱼ/100) )²                        (p₀ = plantenes kaloriandel, pⱼ = animalsk j sin)
 *
 * Egenskaper (se docs/scoring/recipe-aggregation-2.0.0.md):
 *  - En helt plantebasert rett får V = 100 (FAKTISK vurdert, ikke `not_applicable`).
 *  - En rett med KUN én animalsk ingrediens får samme skår som ingrediensens velferdsskår.
 *  - Lave velferdsskårer trekker mer ned enn et aritmetisk snitt, men mildere enn et uvektet produkt.
 *  - En liten kaloriandel (f.eks. en ts smør) påvirker bare skåren litt.
 *  - Oppdeling av samme råvare i flere linjer endrer ikke resultatet (ingen ingrediensantallsstraff).
 *  - Mangler en animalsk ingrediens velferdsdata, regnes retten uten den når utslaget er lite selv i verste
 *    fall, ellers med en skår lånt fra lignende dyr (#756, `welfareGap.ts`). Leseren får en merknad.
 *  - Mangler en animalsk ingrediens vekt eller kalorier, er retten «Ikke vurdert», aldri en tallverdi.
 *
 * Ingrediensnivåets `welfare@1.0.0` (`welfareScoreV1`) er UENDRET; denne modulen aggregerer bare.
 */

const WELFARE_RECIPE_V2_DATA_VERSION = "welfare-recipe-calorie-powermean@2.1.0";

/** Én dyrevelferds-relevant kandidatlinje (etter underoppskrift-utflating og masseoppløsning). */
export interface RecipeWelfareLineV2 {
  ingredientId: string;
  /** Ingrediensen linjen peker på, eller `undefined` når den ikke finnes i korpuset (ukjent kategori). */
  ingredient: Ingredient | undefined;
  /** Løst masse i gram, eller `undefined` når massen ikke kunne fastsettes. */
  massGrams: number | undefined;
  /** Ingrediensens kcal per 100 g (fra helsebevis), eller `undefined` når kaloridata mangler. */
  kcalPer100g: number | undefined;
  /** Alle bevis for ingrediensen (velferd leses herfra via `welfareScoreV1`). */
  evidence: EvidenceItem[];
  /**
   * Mengdeløs pynt, stekefett eller smakssetting (ADR 0054, `isMinorUseLine`).
   * Slike linjer er neglisjerbare i masse og energi: en animalsk garnityr uten oppgitt mengde holdes
   * derfor UTENFOR kaloriberegningen og BLOKKERER ikke vurderingen (i motsetning til et reelt datahull
   * på en substansiell animalsk linje, som gir «Ikke vurdert»).
   */
  negligible?: boolean;
}

export interface RecipeWelfareV2Options {
  computedAt: string;
  recipeId: string;
  /** Smitter `isExampleData` fra oppskriften (linjenes egen eksempeldata smitter i tillegg). */
  recipeIsExampleData: boolean;
  /** Andel linjer som fikk løst masse (line-basert, fra `resolveRecipeMassLines`). Senker confidence. */
  massCoverage: number;
  /** Ekstra forbehold å ta med (f.eks. underoppskrift-/masse-caveats). */
  extraCaveats?: string[];
  /**
   * Rettens etikkskår for en gitt dyrevelferd, med dagens formel og tak. Brukes til å måle utslaget av
   * ingredienser som mangler data (#756). Utelatt når retten ikke kan få etikkskår.
   */
  ethicsValueOf?: (welfareValue: number) => number;
  /** Overstyr de vedtatte valgene (sammenligning av alternativer i tester). */
  policy?: WelfarePolicy;
}

interface CriticalFlags {
  /**
   * Kritiske velferdsflagg fra ingrediensene som har velferdsdata. De følger med også når retten er «Ikke
   * vurdert», så et dokumentert funn når publiserings-gaten selv om en annen ingrediens mangler tall.
   */
  criticalFlags: string[];
  criticalFlagsByIngredient: { ingredientId: string; flags: string[] }[];
}

/**
 * Velferdstilstandene, skilt så `assessed` og `score` aldri kan motsi hverandre:
 *  - `vegan`:  ingen vesentlig animalsk andel (score = 100). Er ikke et kostmerke; se `recipeDietOf`.
 *  - `animal`: vurdert animalsk rett (kalorivektet potensmiddel).
 *  - `unassessed_missing_calories`: en animalsk ingrediens mangler vekt eller kalorier.
 */
export type RecipeWelfareV2Result = CriticalFlags &
  (
    | { kind: "vegan"; applicable: true; assessed: true; score: Score; gap?: undefined }
    | {
        kind: "animal";
        applicable: true;
        assessed: true;
        score: Score;
        /** Hvordan ingredienser uten velferdsdata er håndtert (#756). Utelatt når ingen mangler data. */
        gap?: WelfareGapResolution;
      }
    | {
        kind: "unassessed_missing_calories";
        applicable: true;
        assessed: false;
        reason: string;
        unassessedIngredientIds: string[];
      }
  );

const VEGAN_SUMMARY =
  `Rettens dyrevelferd (${FORMULA_VERSIONS.welfareRecipeV2}): helt plantebasert rett – ingen direkte dyrevelferds` +
  "belastning fra animalske ingredienser, så skåren er en faktisk vurdert 100.";

/** Samme skår, men retten har animalsk garnityr uten mengde og skal ikke kalles plantebasert. */
const NEGLIGIBLE_ANIMAL_SUMMARY =
  `Rettens dyrevelferd (${FORMULA_VERSIONS.welfareRecipeV2}): de animalske ingrediensene har ingen oppgitt mengde og ` +
  "regnes som ubetydelige, så skåren er 100. Retten er ikke helt plantebasert.";

const WELFARE_EXPLAINER =
  "Dyrevelferdsskåren uttrykker i hvilken grad retten unngår eller begrenser direkte dyrevelferds" +
  "belastning fra animalske ingredienser. En helt plantebasert rett får 100. Animalske ingredienser " +
  "trekker ned etter kaloriandel og vurdert produksjonsvelferd (kalorivektet potensmiddel, r = 0,5).";

/** Velferden en animalsk ingrediens bidrar med i retten. */
interface IngredientWelfare {
  value: number;
  confidence: number;
  composite?: CompositeWelfarePart;
  /** Merknadene leseren skal se: godtatte kritiske funn og hvor stor del av varen som er animalsk. */
  notices?: string[];
  /** Skåren er lånt fra lignende dyr fordi ingrediensen mangler data. */
  borrowed?: true;
}

/** Distinkte ingrediens-id-er i første-forekomst-rekkefølge. */
function distinctIds(lines: readonly RecipeWelfareLineV2[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of lines) {
    if (seen.has(line.ingredientId)) continue;
    seen.add(line.ingredientId);
    out.push(line.ingredientId);
  }
  return out;
}

/**
 * Beregner `welfare-recipe` fra dyrevelferds-relevante kandidatlinjer. Ren funksjon – kaster aldri.
 * Kalorivekting: cᵢ = masse_g/100 × kcal/100 g. Se modul-doc for formelen.
 */
export function computeRecipeWelfareV2(
  lines: readonly RecipeWelfareLineV2[],
  options: RecipeWelfareV2Options,
): RecipeWelfareV2Result {
  const { computedAt, recipeId, recipeIsExampleData, massCoverage } = options;
  const extraCaveats = options.extraCaveats ?? [];
  const policy = options.policy ?? WELFARE_POLICY;

  // Animalske linjer = kjente ingredienser som er, eller kan være, animalske (`animalOriginOf`, #714):
  // også honning og majones, som ligger i andre kategorier. Ukjente ingredienser (ikke i korpuset) kan
  // IKKE klassifiseres som animalske; de senker i stedet confidence via massCoverage.
  const animalLines = lines.filter(
    (line): line is RecipeWelfareLineV2 & { ingredient: Ingredient } =>
      line.ingredient !== undefined && isWelfareRelevant(line.ingredient),
  );
  // Neglisjerbare animalske garnityrlinjer (bevisst mengdeløse, ADR 0054) er unntatt både velferds- og
  // kalorikravet: de holdes utenfor beregningen i stedet for å blokkere hele vurderingen.
  const substantiveAnimalLines = animalLines.filter((line) => line.negligible !== true);

  // ── Plantebasert (eller kun neglisjerbar animalsk garnityr): ingen substansiell animalsk belastning ──
  // → faktisk vurdert 100 (ikke `not_applicable`). Krever IKKE kaloridata for å fastslå fraværet av
  // substansiell animalsk produksjon; confidence reflekterer likevel uløste linjer / ukjent
  // kategorisering (via massCoverage).
  if (substantiveAnimalLines.length === 0) {
    const confidence = clamp(massCoverage, 0, 1);
    const isExampleData =
      recipeIsExampleData || lines.some((line) => line.ingredient?.isExampleData ?? false);
    const caveats = [WELFARE_EXPLAINER, MISSING_DATA_CAVEAT, ...extraCaveats];
    if (massCoverage < 1) {
      caveats.push(
        "Noen ingredienslinjer kunne ikke løses fullt ut; det senker sikkerheten i den plantebaserte vurderingen.",
      );
    }
    const negligibleGarnish = animalLines.filter((line) => line.negligible === true);
    const hasGarnish = negligibleGarnish.length > 0;
    const varying = [
      ...new Set(
        lines.flatMap((line) =>
          line.ingredient !== undefined && animalOriginOf(line.ingredient) === "varies"
            ? [line.ingredient.canonicalName.toLocaleLowerCase("nb")]
            : [],
        ),
      ),
    ];
    const plantBased = !hasGarnish && varying.length === 0;
    if (varying.length > 0) {
      caveats.push(
        `Regnet med ${varying.join(", ")} uten melk og egg. Noen merker har det, så retten er ikke ` +
          "sikkert plantebasert.",
      );
    }
    if (hasGarnish) {
      caveats.push(
        `Animalsk garnityr uten oppgitt mengde er neglisjerbart og ikke tatt med i skåren: ` +
          `${[...new Set(negligibleGarnish.map((line) => line.ingredientId))].join(", ")}.`,
      );
    }
    if (isExampleData) caveats.push("Eksempeldata – ikke en reell vurdering.");
    const score = Score.parse({
      subjectType: "recipe",
      subjectId: recipeId,
      dimension: "welfare",
      basis: "unspecified",
      value: 100,
      confidence,
      formulaVersion: FORMULA_VERSIONS.welfareRecipeV2,
      dataVersion: WELFARE_RECIPE_V2_DATA_VERSION,
      computedAt,
      explanation: {
        summary: plantBased
          ? VEGAN_SUMMARY
          : hasGarnish
            ? NEGLIGIBLE_ANIMAL_SUMMARY
            : `Rettens dyrevelferd (${FORMULA_VERSIONS.welfareRecipeV2}): 100, regnet med ${varying.join(", ")} uten melk og egg.`,
        factors: [
          {
            label: plantBased ? "Plantebasert rett" : "Ingen vesentlig animalsk andel",
            contribution: 100,
            value: 100,
            weight: 1,
            evidenceIds: [],
            note: plantBased
              ? "Ingen animalske ingredienser – ingen direkte dyrevelferdsbelastning (100/100)."
              : "Ingen animalske ingredienser med betydning for skåren (100/100).",
          },
        ],
        evidenceIds: [],
        caveats,
      },
      isExampleData,
    });
    return {
      kind: "vegan",
      applicable: true,
      assessed: true,
      score,
      criticalFlags: [],
      criticalFlagsByIngredient: [],
    };
  }

  // Skår hver DISTINKT animalsk ingrediens med velferdsdata FØR kalorisjekken, så kritiske velferdsflagg
  // (etikk-veto) samles inn også når retten ender som «Ikke vurdert». Fisk skåres alltid (streng føre-var = vurdering, ikke datahull);
  // øvrige animalske kategorier krever skårbart velferdsbevis. Ingrediens-id er identiteten – aldri navn –
  // og samme ingrediens på flere linjer skåres én gang (invariant under linje-oppdeling).
  const isAssessable = (line: RecipeWelfareLineV2 & { ingredient: Ingredient }): boolean =>
    line.ingredient.category === "fisk_skalldyr" ||
    line.evidence.some((ev) => isScorableWelfareEvidence(ev, line.ingredient.id));
  const welfareByIngredientId = new Map<string, IngredientWelfare>();
  const criticalFlags: string[] = [];
  const criticalFlagsByIngredient: { ingredientId: string; flags: string[] }[] = [];
  const usedEvidenceIds: string[] = [];
  for (const line of substantiveAnimalLines) {
    if (!isAssessable(line) || welfareByIngredientId.has(line.ingredient.id)) continue;
    const result = welfareScoreV1(
      { ingredient: line.ingredient, evidence: line.evidence },
      { computedAt, policy },
    );
    if (!result.applicable) continue; // kan ikke skje (kategori-filteret), men typesikkert
    welfareByIngredientId.set(line.ingredient.id, {
      value: result.score.value,
      confidence: result.score.confidence,
      ...(result.composite ? { composite: result.composite } : {}),
      notices: result.score.explanation.notices,
    });
    usedEvidenceIds.push(...result.score.explanation.evidenceIds);
    if (result.criticalFlags.length > 0) {
      const flags = result.criticalFlags.map((flag) => `${line.ingredient.canonicalName}: ${flag}`);
      criticalFlags.push(...flags);
      criticalFlagsByIngredient.push({ ingredientId: line.ingredient.id, flags });
    }
  }

  // ── Manglende kalorigrunnlag: hver animalsk linje MÅ ha løst masse OG kcal for å beregne kaloriandel. ──
  // Manglende kaloridata tolkes ALDRI som null kalorier. Kritiske velferdsflagg følger fortsatt med.
  const missingCalories = substantiveAnimalLines.filter(
    (line) => line.massGrams === undefined || line.kcalPer100g === undefined,
  );
  if (missingCalories.length > 0) {
    const namesOf = (affected: typeof missingCalories) => [
      ...new Set(affected.map((line) => line.ingredient.canonicalName)),
    ];
    const withoutWeight = namesOf(missingCalories.filter((line) => line.massGrams === undefined));
    const withoutKcal = namesOf(missingCalories.filter((line) => line.massGrams !== undefined));
    const missing = [
      ...(withoutWeight.length > 0 ? [`vekten mangler for ${withoutWeight.join(", ")}`] : []),
      ...(withoutKcal.length > 0 ? [`kaloridata mangler for ${withoutKcal.join(", ")}`] : []),
    ];
    return {
      kind: "unassessed_missing_calories",
      applicable: true,
      assessed: false,
      reason:
        `Kaloriandelen til de animalske ingrediensene kan ikke beregnes (${missing.join("; ")}); ` +
        "dyrevelferd er ikke vurdert. Manglende tall tolkes ikke som null kalorier.",
      unassessedIngredientIds: distinctIds(missingCalories),
      criticalFlags,
      criticalFlagsByIngredient,
    };
  }

  // ── Ingredienser uten velferdsdata (#756): regn uten dem, eller lån skår fra lignende dyr. ──
  const caloriesOf = (line: RecipeWelfareLineV2): number | undefined =>
    line.massGrams === undefined || line.kcalPer100g === undefined
      ? undefined
      : (line.massGrams / 100) * line.kcalPer100g;
  const gapParts: WelfareCaloriePart[] = lines.flatMap((line) => {
    const calories = line.negligible === true ? undefined : caloriesOf(line);
    if (line.ingredient === undefined || calories === undefined) return [];
    return [
      {
        ingredient: line.ingredient,
        calories,
        welfare: isWelfareRelevant(line.ingredient)
          ? welfareByIngredientId.get(line.ingredient.id)?.value
          : SCORE_CEIL,
      },
    ];
  });
  const gap = resolveWelfareGap(gapParts, { policy, ethicsValueOf: options.ethicsValueOf });
  const excludedIds = new Set(gap?.step === "excluded" ? gap.ingredientIds : []);
  if (gap?.step === "borrowed") {
    for (const { ingredientIds, value, confidence } of gap.loans) {
      for (const id of ingredientIds) {
        welfareByIngredientId.set(id, { value, confidence, borrowed: true });
      }
    }
  }

  // ── Kalorivektet potensmiddel over rettens linjer. ──
  const factors: ScoreFactor[] = [];
  const caveats = [WELFARE_EXPLAINER, MISSING_DATA_CAVEAT, ...extraCaveats];

  // Kaloribidrag per linje. Inkludert i nevneren: alle animalske linjer (de har masse+kcal nå), og
  // PLANTElinjer med både masse og kcal. En planteingrediens UTEN kaloridata holdes UTENFOR nevneren –
  // konservativt, fordi plantekaloriene som ellers ville hatt qᵢ = 1 da ikke brukes til å heve skåren
  // (senker i stedet kalori-dekningen og confidence). Gjelder KUN kjente plantekategorier; ukjente
  // ingredienser er allerede holdt utenfor (ikke klassifiserbare).
  let totalCalories = 0;
  let animalCalories = 0;
  let weightedWelfareConfidence = 0; // Σ (cᵢ/Σc_animal)·conf_i, akkumuleres og normaliseres til slutt
  let plantIncludedCalories = 0;
  let excludedCalories = 0;
  const weighted: { calories: number; welfare: number }[] = [];
  const plantsWithoutKcal: string[] = [];
  const negligibleAnimalIds: string[] = [];

  for (const line of lines) {
    const isAnimal = line.ingredient !== undefined && isWelfareRelevant(line.ingredient);
    const calories = caloriesOf(line);
    if (line.negligible === true) {
      // Bevisst mengdeløs garnityr (ADR 0054): neglisjerbar i masse/energi, holdes utenfor.
      if (isAnimal) negligibleAnimalIds.push(line.ingredientId);
      continue;
    }
    if (line.ingredient === undefined) continue; // massCoverage bærer usikkerheten
    if (calories === undefined) {
      // Kjent planteingrediens uten kaloridata eller vekt: konservativt holdt utenfor nevneren. Mangler
      // vekten, står det i masse-forbeholdet (`missingMassCaveats`), ikke som manglende kaloridata (#582).
      if (!isAnimal && line.massGrams !== undefined) {
        plantsWithoutKcal.push(line.ingredient.canonicalName);
      }
      continue;
    }
    if (excludedIds.has(line.ingredient.id)) {
      excludedCalories += calories;
      continue;
    }
    totalCalories += calories;
    if (isAnimal) {
      const w = welfareByIngredientId.get(line.ingredient.id)!;
      weighted.push({ calories, welfare: w.value });
      animalCalories += calories;
      weightedWelfareConfidence += calories * w.confidence;
    } else {
      weighted.push({ calories, welfare: SCORE_CEIL });
      plantIncludedCalories += calories;
    }
  }

  // Uten en positiv kaloribasis (f.eks. alle kcal = 0) kan intensiteten ikke dannes → «Ikke vurdert».
  const value = calorieWeightedWelfare(weighted);
  if (value === undefined) {
    return {
      kind: "unassessed_missing_calories",
      applicable: true,
      assessed: false,
      reason:
        "Retten mangler et positivt kalorigrunnlag (alle kaloribidrag er null), så kaloriandelene – og " +
        "dermed dyrevelferdsskåren – kan ikke beregnes.",
      unassessedIngredientIds: distinctIds(substantiveAnimalLines),
      criticalFlags,
      criticalFlagsByIngredient,
    };
  }

  // Forklaringsfaktorer: kaloriandel pᵢ (vekt), velferdsverdi vᵢ, og bidrag pᵢ·qᵢ til middelet R (der
  // V = 100·R²). Ett samlet plantefaktor + ett per distinkt animalsk ingrediens.
  if (plantIncludedCalories > 0) {
    const p = plantIncludedCalories / totalCalories;
    factors.push({
      label: "Plantebaserte ingredienser",
      contribution: p, // qᵢ = 1
      value: 100,
      weight: Number(p.toFixed(6)),
      evidenceIds: [],
      note: `kaloriandel ${(p * 100).toFixed(1)} % × velferdsverdi 1,0 (plantebasert)`,
    });
  }
  // Aggreger animalsk kaloriandel per distinkt ingrediens (invariant under linje-oppdeling).
  const animalCaloriesByIngredient = new Map<string, number>();
  const animalNameById = new Map<string, string>();
  for (const line of substantiveAnimalLines) {
    if (excludedIds.has(line.ingredient.id)) continue;
    const c = (line.massGrams! / 100) * line.kcalPer100g!;
    animalCaloriesByIngredient.set(
      line.ingredient.id,
      (animalCaloriesByIngredient.get(line.ingredient.id) ?? 0) + c,
    );
    animalNameById.set(line.ingredient.id, line.ingredient.canonicalName);
  }
  for (const [ingredientId, c] of animalCaloriesByIngredient) {
    const w = welfareByIngredientId.get(ingredientId)!;
    const p = c / totalCalories;
    const contribution = p * welfareQuality(w.value);
    const name = animalNameById.get(ingredientId) ?? ingredientId;
    factors.push({
      label: w.composite ? `${name} (bare den animalske delen)` : name,
      contribution,
      // `value` beskriver dyrets velferd for leseren. En lånt skår sier ingenting om akkurat dette dyret.
      ...(w.borrowed
        ? { borrowed: true as const }
        : { value: w.composite?.animalValue ?? w.value }),
      ...(w.composite ? { animalPartOnly: true as const } : {}),
      weight: Number(p.toFixed(6)),
      evidenceIds: [],
      note:
        `kaloriandel ${(p * 100).toFixed(1)} % × √(velferd ${w.value.toFixed(1)}/100) = ` +
        `${contribution.toFixed(4)} (${w.borrowed ? "lånt skår" : w.composite ? FORMULA_VERSIONS.welfareCompositeV1 : FORMULA_VERSIONS.welfareV1}, ` +
        `confidence ${w.confidence.toFixed(2)})`,
    });
  }

  // Confidence: kaloriveid velferds-confidence × kalori-dekning × massedekning. Uten substansielle
  // animalske kalorier (kun neglisjerbare garnityr igjen) er velferdsbelastningen forsvinnende, så
  // velferds-confidencen settes nøytralt til 1 (dekningsfaktorene bærer usikkerheten).
  const animalWelfareConfidence =
    animalCalories > 0 ? weightedWelfareConfidence / animalCalories : 1;
  const resolvedMass = lines.reduce((sum, l) => sum + (l.massGrams ?? 0), 0);
  const massWithKcal = lines.reduce(
    (sum, l) => sum + (l.massGrams !== undefined && l.kcalPer100g !== undefined ? l.massGrams : 0),
    0,
  );
  const kcalMassCoverage = resolvedMass > 0 ? massWithKcal / resolvedMass : 0;
  const confidence = clamp(
    animalWelfareConfidence *
      kcalMassCoverage *
      clamp(massCoverage, 0, 1) *
      (1 - excludedCalories / (totalCalories + excludedCalories)),
    0,
    1,
  );

  if (plantsWithoutKcal.length > 0) {
    caveats.push(
      `Noen plantebaserte ingredienser mangler kaloridata og er konservativt holdt utenfor nevneren ` +
        `(de kan ikke heve skåren); det senker sikkerheten. Gjelder: ${[...new Set(plantsWithoutKcal)].join(", ")}.`,
    );
  }
  if (kcalMassCoverage < 1) {
    caveats.push(
      `Kalori-dekning: ${(kcalMassCoverage * 100).toFixed(0)} % av den løste massen har kcal-data.`,
    );
  }
  if (negligibleAnimalIds.length > 0) {
    caveats.push(
      `Animalsk garnityr uten oppgitt mengde er neglisjerbart og holdt utenfor kaloriberegningen: ` +
        `${[...new Set(negligibleAnimalIds)].join(", ")}.`,
    );
  }
  if (criticalFlags.length > 0) {
    caveats.push(`Kritiske velferdsflagg: ${criticalFlags.length} funn (se etikk-veto).`);
  }
  const isExampleData =
    recipeIsExampleData || lines.some((line) => line.ingredient?.isExampleData ?? false);
  if (isExampleData) caveats.push("Eksempeldata – ikke en reell vurdering.");

  // Sammensatte varer uten kjent animalsk andel er regnet som helt animalske, enten skåren er lånt eller ikke.
  const countedWhole = substantiveAnimalLines.flatMap(({ ingredient }) =>
    policy.compositeCounts === "animal_part" &&
    welfareByIngredientId.get(ingredient.id)?.composite === undefined &&
    !excludedIds.has(ingredient.id) &&
    isPartlyAnimal(ingredient)
      ? [ingredient]
      : [],
  );
  const notices = [
    ...new Set([...welfareByIngredientId.values()].flatMap((w) => w.notices ?? [])),
    ...(gap ? welfareGapNotices(gap) : []),
    ...unknownAnimalShareNotice(countedWhole),
  ];
  if (gap) caveats.push(...gap.caveats);

  // Av en sammensatt vare er bare den animalske delen av kaloriene animalsk.
  const animalShare =
    [...animalCaloriesByIngredient].reduce(
      (sum, [id, calories]) =>
        sum + calories * (welfareByIngredientId.get(id)!.composite?.animalCalorieShare ?? 1),
      0,
    ) / totalCalories;
  const score = Score.parse({
    subjectType: "recipe",
    subjectId: recipeId,
    dimension: "welfare",
    basis: "unspecified",
    value,
    confidence,
    formulaVersion: FORMULA_VERSIONS.welfareRecipeV2,
    dataVersion: WELFARE_RECIPE_V2_DATA_VERSION,
    computedAt,
    explanation: {
      summary:
        `Rettens dyrevelferd (${FORMULA_VERSIONS.welfareRecipeV2}): kalorivektet potensmiddel (r = 0,5). Animalske ` +
        `ingredienser står for ${(animalShare * 100).toFixed(1)} % av kaloriene og trekker skåren til ${value.toFixed(1)}/100.` +
        (gap?.step === "excluded" ? ` Regnet uten ${gap.names.join(", ")}.` : ""),
      factors,
      evidenceIds: usedEvidenceIds,
      caveats,
      ...(notices.length > 0 ? { notices } : {}),
    },
    isExampleData,
  });
  return {
    kind: "animal",
    applicable: true,
    assessed: true,
    score,
    criticalFlags,
    criticalFlagsByIngredient,
    ...(gap ? { gap } : {}),
  };
}
