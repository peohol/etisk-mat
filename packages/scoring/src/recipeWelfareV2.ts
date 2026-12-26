import {
  Score,
  animalOriginOf,
  isWelfareRelevant,
  type EvidenceItem,
  type Ingredient,
  type ScoreFactor,
} from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import { isScorableWelfareEvidence, welfareScoreV1 } from "./welfareV1";
import { clamp, MISSING_DATA_CAVEAT, SCORE_CEIL } from "./recipeAggregateCommon";

/**
 * Rettens dyrevelferdsskår `welfare-recipe@2.0.0` – KALORIVEKTET POTENSMIDDEL (ADR 0175).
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
 *  - Manglende data tolkes ALDRI som perfekt velferd: animalske ingredienser uten velferds- eller
 *    kaloridata gir «Ikke vurdert» (egen tilstand), aldri en tallverdi.
 *
 * Ingrediensnivåets `welfare@1.0.0` (`welfareScoreV1`) er UENDRET; denne modulen aggregerer bare.
 */

/** Potensmiddel-parameter r = 0,5: qᵢ = (vᵢ/100)^r, og V = 100·(Σcᵢqᵢ/Σcᵢ)^(1/r). */
export const WELFARE_RECIPE_POWER_MEAN_R = 0.5;

const WELFARE_RECIPE_V2_DATA_VERSION = "welfare-recipe-calorie-powermean@2.0.0";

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
   * BEVISST mengdeløs linje («etter smak»/garnityr, ADR 0054 – masseårsak `unspecified_quantity`).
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
}

/**
 * Diskriminert union som skiller de fire velferdstilstandene tydelig, slik at `applicable`/`assessed`/
 * `score` aldri kan havne i selvmotsigende tilstander:
 *  - `vegan`:  ingen vesentlig animalsk andel (score = 100). Er ikke et kostmerke; se `recipeDietOf`.
 *  - `animal`: vurdert animalsk rett (kalorivektet potensmiddel).
 *  - `unassessed_missing_welfare`:  animalsk ingrediens mangler gyldig velferdsvurdering.
 *  - `unassessed_missing_calories`: animalsk ingrediens mangler kalori-/massegrunnlag.
 */
export type RecipeWelfareV2Result =
  | {
      kind: "vegan";
      applicable: true;
      assessed: true;
      score: Score;
      criticalFlags: string[];
      criticalFlagsByIngredient: { ingredientId: string; flags: string[] }[];
    }
  | {
      kind: "animal";
      applicable: true;
      assessed: true;
      score: Score;
      criticalFlags: string[];
      criticalFlagsByIngredient: { ingredientId: string; flags: string[] }[];
    }
  | {
      kind: "unassessed_missing_welfare";
      applicable: true;
      assessed: false;
      reason: string;
      unassessedIngredientIds: string[];
      /**
       * Kritiske velferdsflagg fra de animalske ingrediensene som FAKTISK har velferdsdata, selv om
       * rettens samlede skår er «Ikke vurdert» (en annen animalsk ingrediens mangler data). Videreføres
       * til etikk-vetoet/publiserings-gaten så et dokumentert kritisk velferdsfunn ikke forsvinner bare
       * fordi en ANNEN ingrediens mangler data (Codex P2).
       */
      criticalFlags: string[];
      criticalFlagsByIngredient: { ingredientId: string; flags: string[] }[];
    }
  | {
      kind: "unassessed_missing_calories";
      applicable: true;
      assessed: false;
      reason: string;
      unassessedIngredientIds: string[];
      /** Se `unassessed_missing_welfare`: kritiske velferdsflagg videreføres også her. */
      criticalFlags: string[];
      criticalFlagsByIngredient: { ingredientId: string; flags: string[] }[];
    };

const VEGAN_SUMMARY =
  "Rettens dyrevelferd (welfare-recipe@2.0.0): helt plantebasert rett – ingen direkte dyrevelferds" +
  "belastning fra animalske ingredienser, så skåren er en faktisk vurdert 100.";

/** Samme skår, men retten har animalsk garnityr uten mengde og skal ikke kalles plantebasert. */
const NEGLIGIBLE_ANIMAL_SUMMARY =
  "Rettens dyrevelferd (welfare-recipe@2.0.0): de animalske ingrediensene har ingen oppgitt mengde og " +
  "regnes som ubetydelige, så skåren er 100. Retten er ikke helt plantebasert.";

const WELFARE_EXPLAINER =
  "Dyrevelferdsskåren uttrykker i hvilken grad retten unngår eller begrenser direkte dyrevelferds" +
  "belastning fra animalske ingredienser. En helt plantebasert rett får 100. Animalske ingredienser " +
  "trekker ned etter kaloriandel og vurdert produksjonsvelferd (kalorivektet potensmiddel, r = 0,5).";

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
 * Beregner `welfare-recipe@2.0.0` fra dyrevelferds-relevante kandidatlinjer. Ren funksjon – kaster aldri.
 * Kalorivekting: cᵢ = masse_g/100 × kcal/100 g. Se modul-doc for formelen.
 */
export function computeRecipeWelfareV2(
  lines: readonly RecipeWelfareLineV2[],
  options: RecipeWelfareV2Options,
): RecipeWelfareV2Result {
  const { computedAt, recipeId, recipeIsExampleData, massCoverage } = options;
  const extraCaveats = options.extraCaveats ?? [];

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
            : `Rettens dyrevelferd (welfare-recipe@2.0.0): 100, regnet med ${varying.join(", ")} uten melk og egg.`,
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

  // Skår hver DISTINKT animalsk ingrediens med velferdsdata FØR mangelsjekkene, så kritiske velferdsflagg
  // (etikk-veto) samles inn selv om rettens samlede skår ender som «Ikke vurdert» fordi en ANNEN animalsk
  // ingrediens mangler data (Codex P2). Fisk skåres alltid (streng føre-var = vurdering, ikke datahull);
  // øvrige animalske kategorier krever skårbart velferdsbevis. Ingrediens-id er identiteten – aldri navn –
  // og samme ingrediens på flere linjer skåres én gang (invariant under linje-oppdeling).
  const isAssessable = (line: RecipeWelfareLineV2 & { ingredient: Ingredient }): boolean =>
    line.ingredient.category === "fisk_skalldyr" ||
    line.evidence.some((ev) => isScorableWelfareEvidence(ev, line.ingredient.id));
  const welfareByIngredientId = new Map<string, { value: number; confidence: number }>();
  const criticalFlags: string[] = [];
  const criticalFlagsByIngredient: { ingredientId: string; flags: string[] }[] = [];
  const usedEvidenceIds: string[] = [];
  for (const line of substantiveAnimalLines) {
    if (!isAssessable(line) || welfareByIngredientId.has(line.ingredient.id)) continue;
    const result = welfareScoreV1(
      { ingredient: line.ingredient, evidence: line.evidence },
      { computedAt },
    );
    if (!result.applicable) continue; // kan ikke skje (kategori-filteret), men typesikkert
    welfareByIngredientId.set(line.ingredient.id, {
      value: result.score.value,
      confidence: result.score.confidence,
    });
    usedEvidenceIds.push(...result.score.explanation.evidenceIds);
    if (result.criticalFlags.length > 0) {
      const flags = result.criticalFlags.map((flag) => `${line.ingredient.canonicalName}: ${flag}`);
      criticalFlags.push(...flags);
      criticalFlagsByIngredient.push({ ingredientId: line.ingredient.id, flags });
    }
  }

  // ── Manglende velferdsdata: hver substansielle animalsk ingrediens MÅ ha en gyldig velferdsvurdering. ──
  // Mangler minst én, får retten ingen endelig dyrevelferds- eller etikkskår (manglende data tolkes aldri
  // som perfekt eller katastrofal velferd) – men kritiske flagg fra de VURDERTE animalske linjene følger med.
  const missingWelfare = substantiveAnimalLines.filter((line) => !isAssessable(line));
  if (missingWelfare.length > 0) {
    const names = distinctIds(missingWelfare).map(
      (id) => missingWelfare.find((l) => l.ingredientId === id)!.ingredient.canonicalName,
    );
    // Pesto og buljong kan være uten animalske råvarer, så teksten sier ikke mer enn vi vet.
    const kindOfMissing = missingWelfare.some(
      (line) => animalOriginOf(line.ingredient) === "uncertain",
    )
      ? "ingredienser som er eller kan være animalske,"
      : "animalske ingredienser";
    return {
      kind: "unassessed_missing_welfare",
      applicable: true,
      assessed: false,
      reason:
        `Retten har ${kindOfMissing} uten kildebelagt velferdsdata (${names.join(", ")}); ` +
        "dyrevelferd er ikke vurdert (ikke en dårlig skår). Retten får ingen endelig dyrevelferds- eller " +
        "etikkskår før velferden er vurdert.",
      unassessedIngredientIds: distinctIds(missingWelfare),
      criticalFlags,
      criticalFlagsByIngredient,
    };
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

  // ── Kalorivektet potensmiddel over rettens linjer. ──
  const factors: ScoreFactor[] = [];
  const caveats = [WELFARE_EXPLAINER, MISSING_DATA_CAVEAT, ...extraCaveats];

  // Kaloribidrag per linje. Inkludert i nevneren: alle animalske linjer (de har masse+kcal nå), og
  // PLANTElinjer med både masse og kcal. En planteingrediens UTEN kaloridata holdes UTENFOR nevneren –
  // konservativt, fordi plantekaloriene som ellers ville hatt qᵢ = 1 da ikke brukes til å heve skåren
  // (senker i stedet kalori-dekningen og confidence). Gjelder KUN kjente plantekategorier; ukjente
  // ingredienser er allerede holdt utenfor (ikke klassifiserbare).
  let totalCalories = 0;
  let numerator = 0; // Σ cᵢ·qᵢ
  let animalCalories = 0;
  let weightedWelfareConfidence = 0; // Σ (cᵢ/Σc_animal)·conf_i, akkumuleres og normaliseres til slutt
  let plantIncludedCalories = 0;
  const plantsWithoutKcal: string[] = [];
  const negligibleAnimalIds: string[] = [];

  for (const line of lines) {
    const isAnimal = line.ingredient !== undefined && isWelfareRelevant(line.ingredient);
    const hasCalories = line.massGrams !== undefined && line.kcalPer100g !== undefined;
    if (line.negligible === true) {
      // Bevisst mengdeløs garnityr (ADR 0054): neglisjerbar i masse/energi, holdes utenfor.
      if (isAnimal) negligibleAnimalIds.push(line.ingredientId);
      continue;
    }
    if (isAnimal) {
      if (!hasCalories) continue; // fanget av missingCalories over; defensivt
      const c = (line.massGrams! / 100) * line.kcalPer100g!;
      const w = welfareByIngredientId.get(line.ingredient!.id)!;
      const q = Math.sqrt(clamp(w.value, 0, 100) / 100);
      totalCalories += c;
      numerator += c * q;
      animalCalories += c;
      weightedWelfareConfidence += c * w.confidence;
    } else if (line.ingredient !== undefined && hasCalories) {
      // Kjent planteingrediens med kaloridata: qᵢ = 1.
      const c = (line.massGrams! / 100) * line.kcalPer100g!;
      totalCalories += c;
      numerator += c; // q = 1
      plantIncludedCalories += c;
    } else if (line.ingredient !== undefined && !hasCalories) {
      // Kjent planteingrediens uten kaloridata eller vekt: konservativt holdt utenfor nevneren. Mangler
      // vekten, står det i masse-forbeholdet (`missingMassCaveats`), ikke som manglende kaloridata (#582).
      if (line.massGrams !== undefined) plantsWithoutKcal.push(line.ingredient.canonicalName);
    }
    // Ukjent ingrediens: allerede holdt utenfor; massCoverage bærer usikkerheten.
  }

  // Uten en positiv kaloribasis (f.eks. alle kcal = 0) kan intensiteten ikke dannes → «Ikke vurdert».
  if (totalCalories <= 0) {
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

  const ratio = numerator / totalCalories; // Σ cᵢqᵢ / Σ cᵢ  ∈ [0,1]
  const value = clamp(100 * Math.pow(ratio, 1 / WELFARE_RECIPE_POWER_MEAN_R), 0, SCORE_CEIL);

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
    const c = (line.massGrams! / 100) * line.kcalPer100g!;
    animalCaloriesByIngredient.set(
      line.ingredient.id,
      (animalCaloriesByIngredient.get(line.ingredient.id) ?? 0) + c,
    );
    animalNameById.set(line.ingredient.id, line.ingredient.canonicalName);
  }
  for (const [ingredientId, c] of animalCaloriesByIngredient) {
    const w = welfareByIngredientId.get(ingredientId)!;
    const q = Math.sqrt(clamp(w.value, 0, 100) / 100);
    const p = c / totalCalories;
    factors.push({
      label: animalNameById.get(ingredientId) ?? ingredientId,
      contribution: p * q,
      value: w.value,
      weight: Number(p.toFixed(6)),
      evidenceIds: [],
      note:
        `kaloriandel ${(p * 100).toFixed(1)} % × √(velferd ${w.value.toFixed(1)}/100) = ` +
        `${(p * q).toFixed(4)} (welfare@1.0.0, confidence ${w.confidence.toFixed(2)})`,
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
    animalWelfareConfidence * kcalMassCoverage * clamp(massCoverage, 0, 1),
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

  const animalShare = animalCalories / totalCalories;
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
        `Rettens dyrevelferd (welfare-recipe@2.0.0): kalorivektet potensmiddel (r = 0,5). Animalske ` +
        `ingredienser står for ${(animalShare * 100).toFixed(1)} % av kaloriene og trekker skåren til ${value.toFixed(1)}/100.`,
      factors,
      evidenceIds: usedEvidenceIds,
      caveats,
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
  };
}
