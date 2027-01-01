import { z } from "zod";
import { EvidenceItem, type EvidenceValueBasis, type EvidenceValueUnit } from "./evidence";
import type { ScoreDimension } from "./score";

/**
 * Admin-innlagt bevis (`enter_data`, ADR 0113, Fase 3b).
 *
 * Når admin fyller et datahull (manglende miljø/pris/velferd/næring) som review-laget fant (ADR 0111),
 * bygges et validert, KILDEBELAGT {@link EvidenceItem} av deterministisk kode her – ikke av en LLM
 * (CLAUDE.md-prinsipp 9). Admin oppgir tallet, enheten, grunnlaget og en kilde, samt et rå kildeutdrag
 * (`freeText`). Tallet kryssjekkes deterministisk mot kildeutdraget (ADR 0101): finnes ikke admins tall
 * igjen i teksten, settes en tydelig ADVARSEL (caveat i `notes` + utfall i apply-laget) – admin kan ha
 * lest av eller omregnet feil. Vi VARSLER (ikke hard-stopp) fordi legitim enhetsomregning ellers ville
 * blokkeres; misttransfer/typo løftes for admin.
 */

const HEALTH_VALUE_UNITS: ReadonlySet<EvidenceValueUnit> = new Set([
  "kcal",
  "kJ",
  "g_protein",
  "g_fat",
  "g_carbohydrate",
  "g_fiber",
  "g_salt",
  "g_sugar",
  "g_total_sugar",
  "g_added_sugar",
  "g_saturated_fat",
  "mg_iron",
  "mg_zinc",
  "mg_calcium",
  "mg_magnesium",
  "mg_potassium",
  "µg_folate",
  "µg_b12",
  "µg_vitamin_d",
  "mg_vitamin_c",
  "mg_vitamin_e",
  "µg_vitamin_a_rae",
  "µg_vitamin_a_re",
  "µg_iodine",
  "µg_selenium",
]);

const ENVIRONMENT_VALUE_UNITS: ReadonlySet<EvidenceValueUnit> = new Set([
  "kg_co2e",
  "l_water",
  "m2_land",
  "g_so2e",
  "g_po4e",
  "l_water_scarcity",
  "ctue_ecotox",
  "biodiversity_risk",
]);

const WELFARE_VALUE_UNITS: ReadonlySet<EvidenceValueUnit> = new Set([
  "wq_feeding",
  "wq_environment",
  "wq_health",
  "wq_behaviour",
  "wq_slaughter",
]);

/**
 * Skåringsdimensjonen en `EvidenceValueUnit` hører til (slik bevis-oppslagene filtrerer). `undefined`
 * for enheter uten en skåringsdimensjon (`g`/`mg`/`µg` uten kontekst, `g_per_ml`-tetthet, `unknown`) og
 * for `animal_calorie_share`, som bare koden regner ut (#756).
 * Ren funksjon.
 */
export function dimensionForValueUnit(unit: EvidenceValueUnit): ScoreDimension | undefined {
  if (unit === "nok") return "price";
  if (HEALTH_VALUE_UNITS.has(unit)) return "health";
  if (ENVIRONMENT_VALUE_UNITS.has(unit)) return "environment";
  if (WELFARE_VALUE_UNITS.has(unit)) return "welfare";
  return undefined;
}

/**
 * Hvilke `valueBasis` skåringslaget FAKTISK konsumerer for en enhet (slik at et fylt hull virkelig
 * teller, ikke bare lagres). Speiler scorerne: næring per_100g (`recipeNutrients`), miljø-LCA per_kg/
 * per_100g (`environmentV1`), `biodiversity_risk` absolutt (indikator i [0,100]), velferd `wq_*`
 * absolutt (`welfareV1`), pris per_kg/per_100g (`recipePrice`). Tom liste ⇒ enheten har ingen skårbar
 * basis (og hører ikke hjemme som et `enter_data`-datahull). Ren funksjon.
 */
export function allowedBasesForValueUnit(unit: EvidenceValueUnit): EvidenceValueBasis[] {
  if (unit === "nok") return ["per_kg", "per_100g"];
  if (HEALTH_VALUE_UNITS.has(unit)) return ["per_100g"];
  if (unit === "biodiversity_risk") return ["absolute"];
  if (ENVIRONMENT_VALUE_UNITS.has(unit)) return ["per_kg", "per_100g"];
  if (WELFARE_VALUE_UNITS.has(unit)) return ["absolute"];
  return [];
}

/**
 * Enhetene admin kan velge for et `enter_data`-bevis i en gitt dimensjon (til UI-nedtrekket). `ethics`
 * er avledet og har ingen direkte bevis ⇒ tom liste. Rekkefølgen følger enhetslistene over. Ren funksjon.
 */
export function valueUnitsForDimension(dimension: ScoreDimension): EvidenceValueUnit[] {
  switch (dimension) {
    case "health":
      return [...HEALTH_VALUE_UNITS];
    case "environment":
      return [...ENVIRONMENT_VALUE_UNITS];
    case "welfare":
      return [...WELFARE_VALUE_UNITS];
    case "price":
      return ["nok"];
    case "ethics":
      return [];
  }
}

/**
 * Grunnlagene (`valueBasis`) som er skårbare for MINST én av dimensjonens enheter (til UI-nedtrekket).
 * Apply-laget håndhever den eksakte (enhet, grunnlag)-kombinasjonen; dette begrenser bare valgene til de
 * relevante. Ren funksjon.
 */
export function valueBasesForDimension(dimension: ScoreDimension): EvidenceValueBasis[] {
  const bases = new Set<EvidenceValueBasis>();
  for (const unit of valueUnitsForDimension(dimension)) {
    for (const basis of allowedBasesForValueUnit(unit)) bases.add(basis);
  }
  return [...bases];
}

/** Tar to tall for å være «samme» (2 % relativ toleranse + bittelite float-gulv) – fanger grove avvik/typo. */
function numbersClose(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(Math.abs(b) * 0.02, 1e-9);
}

/**
 * Kandidat-tallverdier for ett tall-token. Tåler manglende heltallsdel («,5»/«.5» → 0,5). Et desimalledd
 * på NØYAKTIG tre siffer MED en heltallsdel er tvetydig (engelsk tusenskille «2,500» = 2500 ELLER norsk
 * desimal = 2,5) – da returneres BEGGE tolkningene, så kryssjekken ikke gir et falskt avvik.
 */
function candidateValues(token: string): number[] {
  const withSeparator = /^(\d*)[.,](\d+)$/.exec(token);
  if (withSeparator !== null) {
    const intPart = withSeparator[1] === "" ? "0" : withSeparator[1]!;
    const frac = withSeparator[2]!;
    const asDecimal = Number(`${intPart}.${frac}`);
    if (frac.length === 3 && withSeparator[1] !== "")
      return [asDecimal, Number(`${intPart}${frac}`)];
    return [asDecimal];
  }
  const integer = /^\d+$/.exec(token);
  return integer !== null ? [Number(token)] : [];
}

/**
 * Deterministisk kryssjekk (ADR 0101) av et admin-innlagt tall mot kildeutdraget: finnes admins `value`
 * igjen som et tall i `freeText` (innenfor en tett toleranse, med tvetydig tusenskille tolket begge veier)?
 * Ren funksjon – ingen I/O, ingen LLM. `found` returneres for forklaring/feilsøking.
 */
export function crossCheckEnteredNumber(
  freeText: string,
  value: number,
): { matched: boolean; found: number[] } {
  // Tall som er DEL AV en etikett (foran-stilt bokstav: «CO2e», «B12», «PM2.5», «E471») er ikke
  // kildetall – en foran-stilt bokstav-grense (`(?<![\p{L}])`) utelukker dem, så et innlagt `2` ikke
  // «matcher» 2-tallet i «CO2». Tall med PÅHENGT enhet («2,5kg») beholdes (kun foran-grensen sjekkes).
  const tokens = freeText.match(/(?<![\p{L}])(?:\d+(?:[.,]\d+)?|[.,]\d+)/gu) ?? [];
  const found = tokens.flatMap(candidateValues);
  return { matched: found.some((candidate) => numbersClose(candidate, value)), found };
}

/** Feltene admin oppgir for et `enter_data`-bevis (id/tidsstempler/dimensjon/claim utledes). */
export interface EnteredEvidenceInput {
  /** Ingrediensen beviset gjelder. */
  ingredientId: string;
  /** Tallverdien admin leste av/regnet ut. */
  value: number;
  /**
   * Valgfritt «typisk spenn» rundt `value` (samme enhet/grunnlag), f.eks. kr/kg-båndet fra sammenlignbare
   * varer (ADR 0080). Rent beskrivende – kryssjekk/skåring bruker fortsatt `value`. Utelates om ukjent.
   */
  valueLow?: number;
  valueHigh?: number;
  valueSampleSize?: number;
  valueUnit: EvidenceValueUnit;
  valueBasis: EvidenceValueBasis;
  /** Rå kildeutdrag admin limte inn (kryssjekkes mot `value`). */
  freeText: string;
  /** Kildetittel (påkrevd – ingen bevis uten kilde). */
  sourceTitle: string;
  /** Kilde-URL (valgfri; må være http(s) – håndheves av kalleren før bygging). */
  sourceUrl?: string;
  /** Egendefinert claim (ellers autogenereres en nøytral formulering). */
  claim?: string;
  /** Confidence i [0, 1]; standard 0,5 (manuell admin-avlesning). */
  confidence?: number;
}

export interface BuildEnteredEvidenceContext {
  /** Tidspunkt (ISO) – settes server-side. */
  now: string;
  /** Resultatet av {@link crossCheckEnteredNumber} (bestemmer caveat-teksten). */
  crossCheckMatched: boolean;
}

/**
 * Bygger et validert, kildebelagt {@link EvidenceItem} fra admins `enter_data`-felter. Ids er
 * DETERMINISTISKE (ingrediens + enhet + grunnlag), så re-anvending er idempotent (samme bevis erstattes,
 * ikke duplisert). Dimensjonen utledes av enheten. Kaster (via Zod) hvis input er ugyldig, eller hvis
 * enheten ikke har en skåringsdimensjon (da hører den ikke hjemme som et `enter_data`-datahull).
 */
export function buildEnteredEvidence(
  input: EnteredEvidenceInput,
  ctx: BuildEnteredEvidenceContext,
): EvidenceItem {
  const dimension = dimensionForValueUnit(input.valueUnit);
  if (dimension === undefined) {
    throw new Error(
      `Enheten «${input.valueUnit}» har ingen skåringsdimensjon og kan ikke legges inn her.`,
    );
  }
  // Håndhev at grunnlaget faktisk er ett skåringslaget konsumerer – ellers ville beviset lagres og
  // hullet markeres løst, men skåren forblir umettet (bevis-oppslaget returnerer det, men scoreren
  // hopper over feil basis). Code-review-funn, ADR 0113.
  const allowedBases = allowedBasesForValueUnit(input.valueUnit);
  if (!allowedBases.includes(input.valueBasis)) {
    throw new Error(
      `Enheten «${input.valueUnit}» krever grunnlag ${allowedBases.join("/")} (ikke «${input.valueBasis}»).`,
    );
  }
  const idStem = `${input.ingredientId}-${input.valueUnit}-${input.valueBasis}`;
  const claim =
    input.claim?.trim() ||
    `Admin-innlagt ${input.valueUnit} (${input.valueBasis}) for ingrediensen: ${input.value}.`;
  const notes = ctx.crossCheckMatched
    ? "Admin-innlagt verdi; tallet ble gjenfunnet i kildeutdraget (ADR 0101-kryssjekk)."
    : `Admin-innlagt verdi. ADVARSEL: tallet ${input.value} ble IKKE gjenfunnet i kildeutdraget ` +
      "(ADR 0101-kryssjekk) – kontroller avlesning/omregning.";
  // «Typisk spenn» tas kun med når det er konsistent med hovedtallet (valueLow ≤ value ≤ valueHigh);
  // ellers utelates det (domeneskjemaet ville uansett avvist et inkonsistent bånd).
  const hasBand =
    input.valueLow !== undefined &&
    input.valueHigh !== undefined &&
    input.valueLow <= input.value &&
    input.value <= input.valueHigh;
  return EvidenceItem.parse({
    id: `ev-admin-${idStem}`,
    subjectType: "ingredient",
    subjectId: input.ingredientId,
    claim,
    dimension,
    value: input.value,
    ...(hasBand ? { valueLow: input.valueLow, valueHigh: input.valueHigh } : {}),
    ...(hasBand && input.valueSampleSize !== undefined
      ? { valueSampleSize: input.valueSampleSize }
      : {}),
    valueUnit: input.valueUnit,
    valueBasis: input.valueBasis,
    source: {
      id: `srcm-admin-${idStem}`,
      sourceType: "manual_entry",
      title: input.sourceTitle,
      ...(input.sourceUrl ? { url: input.sourceUrl } : {}),
      retrievedAt: ctx.now,
    },
    confidence: input.confidence ?? 0.5,
    retrievedAt: ctx.now,
    notes,
  });
}

/**
 * Hvor godt matvaren næringstallene kommer fra, passer ingrediensen (#683): `same_food` er samme matvare
 * (pasta ← lasagneplater, begge vanlig tørr pasta), `proxy` er en stedfortreder (lønnesirup ← sirup).
 * Avgjør sikkerheten, uavhengig av om tallene lånes i korpuset eller hentes fra Matvaretabellen.
 */
export const NutritionMatch = z.enum(["same_food", "proxy"]);
export type NutritionMatch = z.infer<typeof NutritionMatch>;

/** Sikkerheten til et næringstall fra en stedfortreder: høyst 0,4, og aldri over 60 % av originalen. */
export function proxyNutritionConfidence(confidence: number): number {
  return Math.min(confidence * 0.6, 0.4);
}

/**
 * Bygger LÅNTE næringsbevis (`borrow_data`, ADR 0115): admin låner et lignende ingrediens' nærings-
 * bevis til en ingrediens som mangler egen næring (`missing_nutrition`/`borrowed_nutrition`). Hvert
 * skårbart kildebevis (dimensjon `health`, med tallverdi) re-nøkles til mål-ingrediensen med BEVART
 * kilde (provenance) og tydelig «lånt»-merking i `notes`. En stedfortreder (standard) får LAVERE
 * confidence (analog usikkerhet); er det samme matvare (`match: "same_food"`), beholdes originalens.
 * Deterministisk id ⇒ idempotent. Ren funksjon. Returnerer tom liste hvis kilden ikke har skårbar næring.
 */
export function buildBorrowedNutritionEvidence(
  sourceEvidence: readonly EvidenceItem[],
  params: {
    targetIngredientId: string;
    sourceIngredientId: string;
    now: string;
    match?: NutritionMatch;
  },
): EvidenceItem[] {
  const sameFood = params.match === "same_food";
  const borrowed: EvidenceItem[] = [];
  for (const ev of sourceEvidence) {
    if (ev.subjectType !== "ingredient") continue;
    if (ev.dimension !== "health") continue;
    if (ev.value === undefined || ev.valueUnit === undefined || ev.valueBasis === undefined)
      continue;
    borrowed.push(
      EvidenceItem.parse({
        id: `ev-borrow-${params.targetIngredientId}-from-${params.sourceIngredientId}-${ev.valueUnit}-${ev.valueBasis}`,
        subjectType: "ingredient",
        subjectId: params.targetIngredientId,
        claim: `Lånt næring (${ev.valueUnit}, ${ev.valueBasis}) fra «${params.sourceIngredientId}»: ${ev.value}. ${sameFood ? "Samme matvare." : "Analog – lavere confidence."}`,
        dimension: "health",
        value: ev.value,
        valueUnit: ev.valueUnit,
        valueBasis: ev.valueBasis,
        source: ev.source,
        confidence: sameFood ? ev.confidence : proxyNutritionConfidence(ev.confidence),
        retrievedAt: params.now,
        notes: sameFood
          ? `Lånt fra «${params.sourceIngredientId}» (samme matvare, borrowed_nutrition).`
          : `Lånt fra «${params.sourceIngredientId}» (analog næring, borrowed_nutrition) – lavere confidence.`,
      }),
    );
  }
  return borrowed;
}
