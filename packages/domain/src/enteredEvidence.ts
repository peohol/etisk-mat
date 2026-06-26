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
 * for enheter uten en skåringsdimensjon (`g`/`mg`/`µg` uten kontekst, `g_per_ml`-tetthet, `unknown`).
 * Ren funksjon.
 */
export function dimensionForValueUnit(unit: EvidenceValueUnit): ScoreDimension | undefined {
  if (unit === "nok") return "price";
  if (HEALTH_VALUE_UNITS.has(unit)) return "health";
  if (ENVIRONMENT_VALUE_UNITS.has(unit)) return "environment";
  if (WELFARE_VALUE_UNITS.has(unit)) return "welfare";
  return undefined;
}

/** Tar to tall for å være «samme» (2 % relativ toleranse + lite absoluttgulv) – fanger grove avvik/typo. */
function numbersClose(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(0.01, Math.abs(b) * 0.02);
}

/**
 * Kandidat-tallverdier for ett tall-token. Et desimalledd på NØYAKTIG tre siffer er tvetydig (engelsk
 * tusenskille «2,500» = 2500 ELLER norsk desimal = 2,5) – da returneres BEGGE tolkningene, så
 * kryssjekken ikke gir et falskt avvik på et gyldig tall.
 */
function candidateValues(token: string): number[] {
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(token);
  if (match === null || match[1] === undefined) return [];
  const intPart = match[1];
  const frac = match[2];
  if (frac === undefined) return [Number(intPart)];
  const asDecimal = Number(`${intPart}.${frac}`);
  if (frac.length === 3) return [asDecimal, Number(`${intPart}${frac}`)];
  return [asDecimal];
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
  const tokens = freeText.match(/\d+(?:[.,]\d+)?/g) ?? [];
  const found = tokens.flatMap(candidateValues);
  return { matched: found.some((candidate) => numbersClose(candidate, value)), found };
}

/** Feltene admin oppgir for et `enter_data`-bevis (id/tidsstempler/dimensjon/claim utledes). */
export interface EnteredEvidenceInput {
  /** Ingrediensen beviset gjelder. */
  ingredientId: string;
  /** Tallverdien admin leste av/regnet ut. */
  value: number;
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
    throw new Error(`Enheten «${input.valueUnit}» har ingen skåringsdimensjon og kan ikke legges inn her.`);
  }
  const idStem = `${input.ingredientId}-${input.valueUnit}-${input.valueBasis}`;
  const claim =
    input.claim?.trim() ||
    `Admin-innlagt ${input.valueUnit} (${input.valueBasis}) for ingrediensen: ${input.value}.`;
  const notes = ctx.crossCheckMatched
    ? "Admin-innlagt verdi; tallet ble gjenfunnet i kildeutdraget (ADR 0101-kryssjekk)."
    : `Admin-innlagt verdi. ADVARSEL: tallet ${input.value} ble IKKE gjenfunnet i kildeutdraget ` +
      "(ADR 0101-kryssjekk) – kontroller avlesning/omregning.";
  return EvidenceItem.parse({
    id: `ev-admin-${idStem}`,
    subjectType: "ingredient",
    subjectId: input.ingredientId,
    claim,
    dimension,
    value: input.value,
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
