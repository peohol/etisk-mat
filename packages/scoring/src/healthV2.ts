import {
  Score,
  type EvidenceValueUnit,
  type ScoreExplanation,
  type ScoreFactor,
} from "@etisk-mat/domain";
import { FORMULA_VERSIONS } from "./versions";
import type { IngredientScoringInput } from "./types";
import { mapFoodGroupAlignment } from "./foodGroupAlignment";
import { foodGroupRefinementFor } from "./foodGroupRefinements";

/**
 * Helseskår for én ingrediens, versjon `health@1.2.1` (NUTRIENT PROFILING – ikke en validert
 * ernæringsmedisinsk fasit). Utvider den re-skopede `health@1.1.0` (ADR 0096) med flere
 * komposisjonsbaserte komponenter, men holder seg BEVISST innenfor det rene komposisjons-/
 * nutrient-profiling-domenet. 1.2.1 KALIBRERER 1.2.0s foreløpige terskler mot kildebelagte
 * referanser (EU-ernæringspåstander, FSA-trafikklys, WCRF, Helsedir/NNR 2023); strukturen er ellers
 * uendret fra 1.2.0. Se docs/scoring/health-1.2.1.md (1.2.0 beholdt som historikk) og ADR 0100/0101.
 *
 * Modellen vurderer KUN næringssammensetning. Den vurderer IKKE (og trekker derfor ikke ned
 * confidence for):
 *   - matrise/prosessering (NOVA o.l.)
 *   - biotilgjengelighet/interaksjoner
 *   - epidemiologiske matgruppeutfall
 *
 *   Delskår                         Vekt   Datagrunnlag (per 100 g / per 100 kcal)
 *   ------------------------------  -----  --------------------------------------------------
 *   A Gunstig næringstetthet         35    fiber/100g, fiber/100kcal, protein/100kcal, mikro/100kcal
 *   B Uheldig næringsbelastning      35    salt, mettet fett, tilsatt/totalt sukker, energitetthet
 *   C Makroprofil/forholdstall       20    fiber/karbo, sukker/karbo, mettet/totalt fett
 *   D Reservert (ikke implementert)  10    (renormaliseres bort – se under)
 *
 * Som i `health@1.1.0` er nevneren for dekning/confidence summen av de DATABÆRENDE delskårenes vekt
 * (HEALTH_V2_INSCOPE_WEIGHT_TOTAL = 90). De 10 reserverte vektpoengene (D) er IKKE en aktiv delskår –
 * de er holdt av til fremtidig komposisjonsbasert kalibrering og inngår verken i verdien eller i
 * confidence-nevneren (de blåser dermed ikke opp usikkerheten). Verdien renormaliseres over de
 * tilgjengelige av A/B/C.
 *
 * Tersklene er nå KALIBRERT (1.2.1, ADR 0101) mot kildebelagte referanser – EU-ernæringspåstander
 * (Forordning (EF) 1924/2006), FSA-trafikklys, WCRFs energitetthetsbånd og Helsedirektoratet/NNR 2023
 * – sanity-sjekket mot Matvaretabellen-korpuset. De er fortsatt heuristiske (ikke en validert
 * medisinsk fasit) og kan finkalibreres videre når korpuset vokser. Se konstantblokken under.
 */

const SCORE_FLOOR = 1;
const SCORE_CEIL = 100;

/** Beskriver inndata-kontrakten (for reproduserbarhet via `dataVersion`). */
const HEALTH_V2_DATA_VERSION = "health-nutrient-profile@1.3.0";

/**
 * Nominelle vekter for delskårene. I `health@1.3.0` (ADR 0108) er det tidligere reserverte D-slottet
 * tatt i bruk av matgruppe-komponenten (kostråd-samsvar, vedtatt vekt 10 %). A/B/C er uendret fra
 * 1.2.1, så sammensetnings­delen av skåren er bevart; D legges til.
 */
export const HEALTH_V2_SUBSCORE_WEIGHTS = {
  beneficialDensity: 35,
  burden: 35,
  macroProfile: 20,
  foodGroup: 10,
} as const;

/** Det reserverte D-slottet er nå i bruk (matgruppe-komponenten); ingen reservert vekt igjen. */
export const HEALTH_V2_RESERVED_WEIGHT = 0;

/**
 * Nevner for dekning/confidence: summen av delskårenes vekt (100 i 1.3.0; var 90 i 1.2.x da D var
 * reservert). Speiler `HEALTH_INSCOPE_WEIGHT_TOTAL`-mønsteret fra `health@1.1.0` (ADR 0096).
 */
export const HEALTH_V2_INSCOPE_WEIGHT_TOTAL = Object.values(HEALTH_V2_SUBSCORE_WEIGHTS).reduce(
  (sum, w) => sum + w,
  0,
);

/** Avgrensninger modellen BEVISST ikke vurderer (samme forbehold som 1.1.0, ADR 0096/0100). */
export const HEALTH_V2_NOT_SCORED = [
  "matrise og prosessering",
  "biotilgjengelighet og interaksjoner",
  "utfallsdata for matgruppen",
] as const;

export const HEALTH_V2_NOT_SCORED_CAVEAT = (items: readonly string[]): string =>
  `Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle ` +
  `oppskrifter likt, så det trekker ikke ned sikkerheten): ${items.join(", ")}.`;

/** Confidence-straff når totalt sukker brukes som proxy for tilsatt sukker (ADR 0100). */
export const ADDED_SUGAR_PROXY_CONFIDENCE_FACTOR = 0.85;

// --- Mikronæringsreferanser (FORELØPIGE) ------------------------------------------------------
/**
 * Referansetetthet per 100 kcal for mikronæringsstoffer, grovt utledet av NNR 2023 /
 * Helsedirektoratets anbefalte daglige inntak (RI) for voksne, fordelt på et 2000 kcal referanse-
 * kosthold: `ref_per_100kcal = RI_per_dag / 2000 × 100 = RI / 20`. Dette er en FORELØPIG, ikke-validert
 * forenkling (TODO: kalibrer mot faktiske referanseverdier og Matvaretabellen-distribusjon, ADR 0100).
 * En matvare som møter referansetettheten regnes som «fullt dekkende» (ratio 1) for det stoffet.
 */
export const MICRONUTRIENT_REFERENCE_PER_100KCAL: Readonly<
  Partial<Record<EvidenceValueUnit, number>>
> = {
  mg_iron: 0.45,
  mg_zinc: 0.45,
  mg_calcium: 40,
  mg_magnesium: 17.5,
  mg_potassium: 175,
  µg_folate: 16.5,
  µg_b12: 0.2,
  µg_vitamin_d: 0.5,
  mg_vitamin_c: 4,
  mg_vitamin_e: 0.5,
  µg_vitamin_a_rae: 40,
  µg_iodine: 7.5,
  µg_selenium: 3,
};

/** Mikronæringsenhetene modellen kjenner (nøklene i referansetabellen). */
export const MICRONUTRIENT_UNITS = Object.keys(
  MICRONUTRIENT_REFERENCE_PER_100KCAL,
) as EvidenceValueUnit[];

// --- Kalibrerte terskler (health@1.2.1) -------------------------------------------------------
// Tersklene er nå forankret i ETABLERTE, kildebelagte referanser i stedet for runde anslag (ADR
// 0101). Primæranker: EU-ernæringspåstander (Forordning (EF) 1924/2006, brukt på norske produkter),
// FSA front-of-pack-trafikklys (rød/gul/grønn per 100 g – mye brukt som nordisk referanse), WCRFs
// energitetthetsbånd, og Helsedirektoratet/NNR 2023-inntak. Tersklene er sanity-sjekket mot
// Matvaretabellen-korpusets faktiske distribusjon (n=47). Fortsatt heuristisk nutrient profiling –
// ikke en validert medisinsk helsevurdering.

// Terskelkonstantene under er EKSPORTERT slik at kalibrerings-provenansdatasettet
// (`healthCalibrationProvenance.ts`) og dets drift-test kan referere ÉN sannhetskilde – ingen
// dobbeltføring av tall mellom kode, datasett og docs. Verdiene/oppførselen er uendret.

/** Fiber per 100 g for full delpoeng. EU «høyt fiberinnhold» = ≥ 6 g/100 g (korpus: p90 ≈ 9,4). */
export const FIBER_PER_100G_HIGH = 6;
/** Fiber per 100 kcal for full delpoeng. EU «høyt fiberinnhold» (alt.) = ≥ 3 g/100 kcal. */
export const FIBER_PER_100KCAL_HIGH = 3;
/** Protein per 100 kcal for full delpoeng. EU «høyt proteininnhold» = 20 E% = 5 g protein/100 kcal. */
export const PROTEIN_PER_100KCAL_HIGH = 5;

/**
 * Energitetthet: «fri» terskel (kcal/100 g) før energi gir trekk, og skala for trekket. WCRF regner
 * < 125 kcal/100 g som LAV energitetthet (fri); skalaen gir ~41 trekk ved 400 kcal/100 g (korpus p75
 * ≈ 345) og når taket ved ~792 kcal/100 g (rene oljer/fett).
 */
export const ENERGY_DENSITY_FREE_KCAL = 125;
const ENERGY_DENSITY_PENALTY_PER_KCAL = 0.15;

/** Salt per 100 g: trekk per gram og tak. FSA-trafikklys rødt ≥ 1,5 g/100 g → ~45 trekk. */
export const SALT_PENALTY_PER_G = 30;
const SALT_PENALTY_CAP = 80;
/**
 * Salt per porsjon (oppskrift): måltidsnært mål, satt ut fra 5 g/dag → ~1,7 g/måltid → ~51 trekk. Helsedirektoratets
 * råd er høyst 5,75 g/dag (#846). En endring av trekket er et metodevalg.
 */
export const SALT_SERVING_PENALTY_PER_G = 30;
const SALT_SERVING_PENALTY_CAP = 80;
/** Mettet fett per 100 g: trekk per gram og tak. FSA-trafikklys rødt ≥ 5 g/100 g → 50 trekk (midt). */
export const SATFAT_PENALTY_PER_G = 10;
const SATFAT_PENALTY_CAP = 70;
/** Tilsatt sukker per 100 g: HARDERE trekk (primær). FSA sukker rødt ≥ 22,5 g/100 g → mot taket. */
export const ADDED_SUGAR_PENALTY_PER_G = 4;
const ADDED_SUGAR_PENALTY_CAP = 80;
/** Totalt sukker per 100 g: MILDERE trekk (svakere proxy når tilsatt sukker mangler – bevisst lav). */
const TOTAL_SUGAR_PROXY_PENALTY_PER_G = 2;
const TOTAL_SUGAR_PROXY_PENALTY_CAP = 50;

/** Intern vekting av belastningskomponentene (sukker noe tyngst; energi moderat). */
const BURDEN_COMPONENT_WEIGHTS = { salt: 1, satfat: 1, sugar: 1.2, energy: 0.6 } as const;

/** Makroforhold: fiber/karbo for full delpoeng (belgvekst-nivå ≈ 0,2; korpus belgvekster ≥ 0,2). */
const FIBER_CARB_RATIO_HIGH = 0.2;

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function avg(values: readonly number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length;
}

// --- Rene, isolert testbare avbildningsfunksjoner ---------------------------------------------

/** Energitetthet → [0,100] (høyere = lavere/bedre energitetthet). Moderat negativ faktor. */
export function mapEnergyDensityPer100g(kcal: number): { value: number; note: string } {
  const penalty = clamp(
    Math.max(0, kcal - ENERGY_DENSITY_FREE_KCAL) * ENERGY_DENSITY_PENALTY_PER_KCAL,
    0,
    100,
  );
  const value = clamp(100 - penalty, 0, 100);
  return { value, note: `energitetthet ${kcal} kcal/100 g → ${value.toFixed(1)}/100` };
}

/** Fiber per 100 g → [0,100]. */
export function mapFiberPer100g(fiberG: number): { value: number; note: string } {
  const value = clamp((Math.max(0, fiberG) / FIBER_PER_100G_HIGH) * 100, 0, 100);
  return { value, note: `fiber ${fiberG} g/100 g → ${value.toFixed(1)}/100` };
}

/** Fiber per 100 kcal → [0,100]. */
export function mapFiberDensityPer100kcal(
  fiberG: number,
  kcal: number,
): { value: number; note: string } | null {
  if (kcal <= 0) return null;
  const per100kcal = (Math.max(0, fiberG) / kcal) * 100;
  const value = clamp((per100kcal / FIBER_PER_100KCAL_HIGH) * 100, 0, 100);
  return { value, note: `fiber ${per100kcal.toFixed(2)} g/100 kcal → ${value.toFixed(1)}/100` };
}

/** Protein per 100 kcal → [0,100]. */
export function mapProteinDensityPer100kcal(
  proteinG: number,
  kcal: number,
): { value: number; note: string } | null {
  if (kcal <= 0) return null;
  const per100kcal = (Math.max(0, proteinG) / kcal) * 100;
  const value = clamp((per100kcal / PROTEIN_PER_100KCAL_HIGH) * 100, 0, 100);
  return { value, note: `protein ${per100kcal.toFixed(2)} g/100 kcal → ${value.toFixed(1)}/100` };
}

/**
 * Mikronæringstetthet → [0,100], som snitt av tilgjengelige mikronæringsstoffers dekningsratio per
 * 100 kcal (capet på 1 per stoff mot {@link MICRONUTRIENT_REFERENCE_PER_100KCAL}). FORELØPIG.
 */
export function mapMicronutrientAdequacy(
  microPer100kcal: Partial<Record<EvidenceValueUnit, number>>,
): { value: number; note: string; count: number } | null {
  const ratios: number[] = [];
  const present: string[] = [];
  for (const unit of MICRONUTRIENT_UNITS) {
    const value = microPer100kcal[unit];
    if (value === undefined) continue;
    const ref = MICRONUTRIENT_REFERENCE_PER_100KCAL[unit];
    if (ref === undefined || ref <= 0) continue;
    ratios.push(clamp(Math.max(0, value) / ref, 0, 1));
    present.push(unit);
  }
  if (ratios.length === 0) return null;
  const value = clamp(avg(ratios) * 100, 0, 100);
  return {
    value,
    note: `mikronæring (${present.length} stoff: ${present.join(", ")}) → ${value.toFixed(1)}/100`,
    count: present.length,
  };
}

/**
 * Sukker-belastning → [0,100] (høyere = lavere belastning). Bruker TILSATT sukker når det finnes
 * (hardere straff); ellers TOTALT sukker som svakere proxy (mildere straff) med `usedProxy = true`.
 */
export function mapAddedSugarBurden(
  addedSugarG: number | undefined,
  totalSugarG: number | undefined,
): { value: number; usedProxy: boolean; note: string } | null {
  if (addedSugarG !== undefined) {
    const penalty = clamp(
      Math.max(0, addedSugarG) * ADDED_SUGAR_PENALTY_PER_G,
      0,
      ADDED_SUGAR_PENALTY_CAP,
    );
    return {
      value: clamp(100 - penalty, 0, 100),
      usedProxy: false,
      note: `tilsatt sukker ${addedSugarG} g/100 g → −${penalty.toFixed(1)}`,
    };
  }
  if (totalSugarG !== undefined) {
    const penalty = clamp(
      Math.max(0, totalSugarG) * TOTAL_SUGAR_PROXY_PENALTY_PER_G,
      0,
      TOTAL_SUGAR_PROXY_PENALTY_CAP,
    );
    return {
      value: clamp(100 - penalty, 0, 100),
      usedProxy: true,
      note: `totalt sukker ${totalSugarG} g/100 g brukt som PROXY for tilsatt sukker → −${penalty.toFixed(1)} (mildere)`,
    };
  }
  return null;
}

/** Salt per 100 g → [0,100] (høyere = lavere belastning). */
export function mapSaltBurdenPer100g(saltG: number): { value: number; note: string } {
  const penalty = clamp(Math.max(0, saltG) * SALT_PENALTY_PER_G, 0, SALT_PENALTY_CAP);
  return {
    value: clamp(100 - penalty, 0, 100),
    note: `salt ${saltG} g/100 g → −${penalty.toFixed(1)}`,
  };
}

/** Salt per porsjon → [0,100] (oppskriftsnivå; måltidsnært saltmål). */
export function mapSaltBurdenPerServing(saltServingG: number): { value: number; note: string } {
  const penalty = clamp(
    Math.max(0, saltServingG) * SALT_SERVING_PENALTY_PER_G,
    0,
    SALT_SERVING_PENALTY_CAP,
  );
  return {
    value: clamp(100 - penalty, 0, 100),
    note: `salt ${saltServingG.toFixed(2)} g/porsjon → −${penalty.toFixed(1)}`,
  };
}

/** Mettet fett per 100 g → [0,100] (høyere = lavere belastning). */
export function mapSatFatBurdenPer100g(satFatG: number): { value: number; note: string } {
  const penalty = clamp(Math.max(0, satFatG) * SATFAT_PENALTY_PER_G, 0, SATFAT_PENALTY_CAP);
  return {
    value: clamp(100 - penalty, 0, 100),
    note: `mettet fett ${satFatG} g/100 g → −${penalty.toFixed(1)}`,
  };
}

/**
 * Karbohydratkvalitet → [0,100] som snitt av tilgjengelige forhold: fiber/karbohydrat (høyere bedre)
 * og sukker/karbohydrat (lavere bedre, bruker TOTALT sukker). Krever karbohydrat > 0.
 */
export function mapCarbohydrateQuality(
  fiberG: number | undefined,
  totalSugarG: number | undefined,
  carbG: number | undefined,
): { value: number; note: string } | null {
  if (carbG === undefined || carbG <= 0) return null;
  const parts: number[] = [];
  const notes: string[] = [];
  if (fiberG !== undefined) {
    const ratio = Math.max(0, fiberG) / carbG;
    const v = clamp((ratio / FIBER_CARB_RATIO_HIGH) * 100, 0, 100);
    parts.push(v);
    notes.push(`fiber/karbo ${(ratio * 100).toFixed(1)} % → ${v.toFixed(1)}`);
  }
  if (totalSugarG !== undefined) {
    const frac = clamp(Math.max(0, totalSugarG) / carbG, 0, 1);
    const v = clamp((1 - frac) * 100, 0, 100);
    parts.push(v);
    notes.push(`sukker/karbo ${(frac * 100).toFixed(1)} % → ${v.toFixed(1)}`);
  }
  if (parts.length === 0) return null;
  return { value: avg(parts), note: notes.join("; ") };
}

/** Fettkvalitet → [0,100] fra mettet fett / totalt fett (lavere andel = bedre). Krever fett > 0. */
export function mapFatQuality(
  satFatG: number | undefined,
  fatG: number | undefined,
): { value: number; note: string } | null {
  if (fatG === undefined || fatG <= 0 || satFatG === undefined) return null;
  const frac = clamp(Math.max(0, satFatG) / fatG, 0, 1);
  const value = clamp((1 - frac) * 100, 0, 100);
  return {
    value,
    note: `mettet/totalt fett ${(frac * 100).toFixed(1)} % → ${value.toFixed(1)}/100`,
  };
}

// --- Felles næringsprofil + kjerneberegning (delt av ingrediens og oppskrift) ------------------

/**
 * Næringsprofil for én enhet (ingrediens per 100 g, eller rettens massevektede profil per 100 g).
 * Alle felter er valgfrie – manglende data fjerner signaler/delskårer, men antas ALDRI å være 0.
 */
export interface HealthV2Profile {
  kcal?: number;
  proteinG?: number;
  fatG?: number;
  carbG?: number;
  fiberG?: number;
  saturatedFatG?: number;
  saltG?: number;
  /** Totalt sukker (mono-/disakkarider). Fra `g_total_sugar`, ev. legacy `g_sugar`. */
  totalSugarG?: number;
  /** Tilsatt sukker (`g_added_sugar`). Mangler ofte; da brukes totalt sukker som proxy. */
  addedSugarG?: number;
  /** Mikronæringsstoffer per 100 g (samme basis som makroene). */
  micros?: Partial<Record<EvidenceValueUnit, number>>;
  /** Kun oppskrift: salt per porsjon (g). Tenner salt-per-porsjon-komponenten i belastning. */
  saltPerServingG?: number;
}

/** En delskår i den aktive formelen (A/B/C/D). */
export interface HealthV2Subscore {
  key: keyof typeof HEALTH_V2_SUBSCORE_WEIGHTS;
  label: string;
  weight: number;
  /** Verdi [0,100] når tilgjengelig; null ellers. */
  value: number | null;
  note: string;
  /** Hvilke evidens-enheter delskåren brukte (for å hente evidenceIds/confidence i wrapperen). */
  unitsUsed: EvidenceValueUnit[];
  reason?: string;
  /**
   * Direkte confidence-bidrag [0,1] for delskårer som IKKE bygger på `EvidenceItem`-enheter
   * (matgruppe-komponenten D – klassifiseringssikkerhet). Wrapperen tar det med i confidence-snittet.
   */
  confidence?: number;
}

export interface HealthV2Computation {
  value: number;
  available: boolean;
  availableWeight: number;
  subscores: HealthV2Subscore[];
  /** Sant hvis totalt sukker ble brukt som proxy for tilsatt sukker (caveat + confidence-straff). */
  usedAddedSugarProxy: boolean;
  /** Alle enheter brukt på tvers av tilgjengelige delskårer (for confidence/evidens). */
  allUnitsUsed: EvidenceValueUnit[];
}

/** Hvilken sukker-enhet ble faktisk brukt for total sugar (for evidens-sporing). */
function totalSugarUnit(
  profile: HealthV2Profile,
  map: ReadonlyMap<EvidenceValueUnit, unknown>,
): EvidenceValueUnit | undefined {
  if (map.has("g_total_sugar")) return "g_total_sugar";
  if (map.has("g_sugar")) return "g_sugar";
  return profile.totalSugarG !== undefined ? "g_total_sugar" : undefined;
}

/**
 * Matgruppe-delskåren D (kostråd-samsvar) gis ferdig beregnet inn til {@link computeHealthV2}: på
 * ingrediensnivå fra ingrediensens kategori+forfining, på oppskriftsnivå massevektet over linjene.
 * `value` er `[1,100]`-samsvaret; `confidence` er klassifiseringssikkerheten. `null` = ikke klassifiserbar.
 */
export interface FoodGroupSubscoreInput {
  value: number;
  note: string;
  confidence: number;
}

/**
 * Beregner `health@1.3.0`-delskårene fra en næringsprofil. Ren funksjon (ingen evidens/confidence) –
 * delt mellom ingrediens- og oppskriftsnivå slik at avbildningene er identiske. `presentUnits` sier
 * hvilke evidens-enheter som faktisk lå til grunn (for evidens-sporing i wrapperen). `foodGroup` er
 * den ferdig beregnede matgruppe-delskåren D (kostråd-samsvar, ADR 0108); utelatt/`null` = ikke
 * klassifiserbar (D faller ut, renormaliseres bort som de andre delskårene).
 */
export function computeHealthV2(
  profile: HealthV2Profile,
  presentUnits: ReadonlySet<EvidenceValueUnit> = new Set(),
  foodGroup?: FoodGroupSubscoreInput | null,
): HealthV2Computation {
  const has = (u: EvidenceValueUnit): boolean => presentUnits.has(u);
  const mapLike = { has: (u: EvidenceValueUnit) => has(u) } as ReadonlyMap<
    EvidenceValueUnit,
    unknown
  >;

  // --- A: Gunstig næringstetthet ---
  const aSignals: { value: number; note: string; units: EvidenceValueUnit[] }[] = [];
  if (profile.fiberG !== undefined) {
    const m = mapFiberPer100g(profile.fiberG);
    aSignals.push({ value: m.value, note: m.note, units: has("g_fiber") ? ["g_fiber"] : [] });
  }
  if (profile.fiberG !== undefined && profile.kcal !== undefined) {
    const m = mapFiberDensityPer100kcal(profile.fiberG, profile.kcal);
    if (m)
      aSignals.push({
        value: m.value,
        note: m.note,
        units: [
          ...(has("g_fiber") ? ["g_fiber" as const] : []),
          ...(has("kcal") ? ["kcal" as const] : []),
        ],
      });
  }
  if (profile.proteinG !== undefined && profile.kcal !== undefined) {
    const m = mapProteinDensityPer100kcal(profile.proteinG, profile.kcal);
    if (m)
      aSignals.push({
        value: m.value,
        note: m.note,
        units: [
          ...(has("g_protein") ? ["g_protein" as const] : []),
          ...(has("kcal") ? ["kcal" as const] : []),
        ],
      });
  }
  if (profile.micros && profile.kcal !== undefined && profile.kcal > 0) {
    const per100kcal: Partial<Record<EvidenceValueUnit, number>> = {};
    for (const [unit, value] of Object.entries(profile.micros)) {
      if (value !== undefined) per100kcal[unit as EvidenceValueUnit] = (value / profile.kcal) * 100;
    }
    const m = mapMicronutrientAdequacy(per100kcal);
    if (m) {
      // kcal inngår i per-100-kcal-beregningen, så den hører med i evidens/confidence (Codex P2).
      const microUnits = Object.keys(profile.micros) as EvidenceValueUnit[];
      aSignals.push({
        value: m.value,
        note: m.note,
        units: [...microUnits, ...(has("kcal") ? ["kcal" as const] : [])],
      });
    }
  }
  const aSubscore: HealthV2Subscore =
    aSignals.length > 0
      ? {
          key: "beneficialDensity",
          label: "Gunstig næringstetthet",
          weight: HEALTH_V2_SUBSCORE_WEIGHTS.beneficialDensity,
          value: avg(aSignals.map((s) => s.value)),
          note: aSignals.map((s) => s.note).join("; "),
          unitsUsed: dedupeUnits(aSignals.flatMap((s) => s.units)),
        }
      : {
          key: "beneficialDensity",
          label: "Gunstig næringstetthet",
          weight: HEALTH_V2_SUBSCORE_WEIGHTS.beneficialDensity,
          value: null,
          note: "",
          unitsUsed: [],
          reason: "Mangler fiber/protein/mikronæring.",
        };

  // --- B: Uheldig næringsbelastning ---
  let usedAddedSugarProxy = false;
  const sugar = mapAddedSugarBurden(profile.addedSugarG, profile.totalSugarG);
  const burdenAvailable =
    profile.saltG !== undefined && profile.saturatedFatG !== undefined && sugar !== null;
  let bSubscore: HealthV2Subscore;
  if (!burdenAvailable) {
    const missing: string[] = [];
    if (profile.saltG === undefined) missing.push("salt");
    if (profile.saturatedFatG === undefined) missing.push("mettet fett");
    if (sugar === null) missing.push("sukker (tilsatt eller totalt)");
    bSubscore = {
      key: "burden",
      label: "Uheldig næringsbelastning",
      weight: HEALTH_V2_SUBSCORE_WEIGHTS.burden,
      value: null,
      note: "",
      unitsUsed: [],
      reason: `Krever salt, mettet fett og sukker; mangler ${missing.join(", ")}.`,
    };
  } else {
    usedAddedSugarProxy = sugar!.usedProxy;
    // Salt: snitt av per 100 g og (oppskrift) per porsjon.
    const saltParts: { value: number; note: string }[] = [mapSaltBurdenPer100g(profile.saltG!)];
    if (profile.saltPerServingG !== undefined)
      saltParts.push(mapSaltBurdenPerServing(profile.saltPerServingG));
    const saltValue = avg(saltParts.map((p) => p.value));
    const satfat = mapSatFatBurdenPer100g(profile.saturatedFatG!);
    const components: { w: number; value: number; note: string; units: EvidenceValueUnit[] }[] = [
      {
        w: BURDEN_COMPONENT_WEIGHTS.salt,
        value: saltValue,
        note: saltParts.map((p) => p.note).join(", "),
        units: ["g_salt"],
      },
      {
        w: BURDEN_COMPONENT_WEIGHTS.satfat,
        value: satfat.value,
        note: satfat.note,
        units: ["g_saturated_fat"],
      },
      {
        w: BURDEN_COMPONENT_WEIGHTS.sugar,
        value: sugar!.value,
        note: sugar!.note,
        units: dedupeUnits(
          [
            profile.addedSugarG !== undefined && has("g_added_sugar")
              ? "g_added_sugar"
              : totalSugarUnit(profile, mapLike),
          ].filter((u): u is EvidenceValueUnit => u !== undefined),
        ),
      },
    ];
    if (profile.kcal !== undefined) {
      const energy = mapEnergyDensityPer100g(profile.kcal);
      components.push({
        w: BURDEN_COMPONENT_WEIGHTS.energy,
        value: energy.value,
        note: energy.note,
        units: has("kcal") ? ["kcal"] : [],
      });
    }
    const totalW = components.reduce((s, c) => s + c.w, 0);
    const value = components.reduce((s, c) => s + c.w * c.value, 0) / totalW;
    bSubscore = {
      key: "burden",
      label: "Uheldig næringsbelastning",
      weight: HEALTH_V2_SUBSCORE_WEIGHTS.burden,
      value,
      note: components.map((c) => c.note).join("; "),
      unitsUsed: dedupeUnits(components.flatMap((c) => c.units)),
    };
  }

  // --- C: Makroprofil/forholdstall ---
  const carbQuality = mapCarbohydrateQuality(profile.fiberG, profile.totalSugarG, profile.carbG);
  const fatQuality = mapFatQuality(profile.saturatedFatG, profile.fatG);
  const cSignals: { value: number; note: string; units: EvidenceValueUnit[] }[] = [];
  if (carbQuality) {
    const units: EvidenceValueUnit[] = ["g_carbohydrate"];
    if (profile.fiberG !== undefined && has("g_fiber")) units.push("g_fiber");
    const ts = totalSugarUnit(profile, mapLike);
    if (profile.totalSugarG !== undefined && ts) units.push(ts);
    cSignals.push({
      value: carbQuality.value,
      note: `karbokvalitet (${carbQuality.note})`,
      units: dedupeUnits(units),
    });
  }
  if (fatQuality) {
    cSignals.push({
      value: fatQuality.value,
      note: `fettkvalitet (${fatQuality.note})`,
      units: ["g_fat", "g_saturated_fat"],
    });
  }
  const cSubscore: HealthV2Subscore =
    cSignals.length > 0
      ? {
          key: "macroProfile",
          label: "Makroprofil/forholdstall",
          weight: HEALTH_V2_SUBSCORE_WEIGHTS.macroProfile,
          value: avg(cSignals.map((s) => s.value)),
          note: cSignals.map((s) => s.note).join("; "),
          unitsUsed: dedupeUnits(cSignals.flatMap((s) => s.units)),
        }
      : {
          key: "macroProfile",
          label: "Makroprofil/forholdstall",
          weight: HEALTH_V2_SUBSCORE_WEIGHTS.macroProfile,
          value: null,
          note: "",
          unitsUsed: [],
          reason: "Mangler karbohydrat-/fettforhold (krever karbohydrat eller fett > 0).",
        };

  // --- D: Kostråd-samsvar (matgruppe) --- (ADR 0108; bygger på kategori/forfining, ikke næringstall).
  // Matgruppe-signalet KOMPLEMENTERER næringsprofilen – det erstatter den ikke. Uten minst én
  // databærende næringsdelskår (A/B/C) gir det ingen skår alene (bevarer «ingen næringsdata»-plassholderen).
  const nutrientAvailable =
    aSubscore.value !== null || bSubscore.value !== null || cSubscore.value !== null;
  const dSubscore: HealthV2Subscore =
    foodGroup !== undefined && foodGroup !== null && nutrientAvailable
      ? {
          key: "foodGroup",
          label: "Kostråd-samsvar (matgruppe)",
          weight: HEALTH_V2_SUBSCORE_WEIGHTS.foodGroup,
          value: clamp(foodGroup.value, SCORE_FLOOR, SCORE_CEIL),
          note: foodGroup.note,
          unitsUsed: [],
          confidence: foodGroup.confidence,
        }
      : {
          key: "foodGroup",
          label: "Kostråd-samsvar (matgruppe)",
          weight: HEALTH_V2_SUBSCORE_WEIGHTS.foodGroup,
          value: null,
          note: "",
          unitsUsed: [],
          reason:
            foodGroup === undefined || foodGroup === null
              ? "Mangler matgruppe-klassifisering."
              : "Ingen næringsdata å forankre matgruppe-signalet i (matgruppe alene gir ikke helseskår).",
        };

  const subscores = [aSubscore, bSubscore, cSubscore, dSubscore];
  let availableWeight = 0;
  let weightedSum = 0;
  for (const s of subscores) if (s.value !== null) availableWeight += s.weight;
  for (const s of subscores) {
    if (s.value === null) continue;
    weightedSum += (s.weight / availableWeight) * s.value;
  }
  const available = availableWeight > 0;
  const allUnitsUsed = dedupeUnits(
    subscores.filter((s) => s.value !== null).flatMap((s) => s.unitsUsed),
  );
  return {
    value: available ? clamp(weightedSum, SCORE_FLOOR, SCORE_CEIL) : SCORE_FLOOR,
    available,
    availableWeight,
    subscores,
    usedAddedSugarProxy,
    allUnitsUsed,
  };
}

function dedupeUnits(units: EvidenceValueUnit[]): EvidenceValueUnit[] {
  return [...new Set(units)];
}

// --- Ingrediensnivå: les evidens → profil → Score --------------------------------------------

interface UnitHit {
  value: number;
  evidenceId: string;
  confidence: number;
}

const SUPPORTED_V2_UNITS: ReadonlySet<EvidenceValueUnit> = new Set<EvidenceValueUnit>([
  "kcal",
  "g_protein",
  "g_fat",
  "g_carbohydrate",
  "g_fiber",
  "g_saturated_fat",
  "g_salt",
  "g_total_sugar",
  "g_sugar",
  "g_added_sugar",
  ...MICRONUTRIENT_UNITS,
]);

/** Leser støttede per-100g-helsebevis for ingrediensen (første treff per enhet vinner). */
function selectV2Nutrients(input: IngredientScoringInput): Map<EvidenceValueUnit, UnitHit> {
  const byUnit = new Map<EvidenceValueUnit, UnitHit>();
  for (const evidence of input.evidence) {
    if (evidence.subjectType !== "ingredient") continue;
    if (evidence.subjectId !== input.ingredient.id) continue;
    if (evidence.dimension !== "health") continue;
    if (evidence.valueBasis !== "per_100g") continue;
    if (evidence.value === undefined || evidence.valueUnit === undefined) continue;
    if (!SUPPORTED_V2_UNITS.has(evidence.valueUnit)) continue;
    if (byUnit.has(evidence.valueUnit)) continue;
    byUnit.set(evidence.valueUnit, {
      value: Math.max(0, evidence.value),
      evidenceId: evidence.id,
      confidence: evidence.confidence,
    });
  }
  return byUnit;
}

/** Bygger en {@link HealthV2Profile} fra et per-enhet-bevis-oppslag (ingrediensnivå). */
export function profileFromUnitMap(
  byUnit: ReadonlyMap<EvidenceValueUnit, UnitHit>,
): HealthV2Profile {
  const get = (u: EvidenceValueUnit): number | undefined => byUnit.get(u)?.value;
  const micros: Partial<Record<EvidenceValueUnit, number>> = {};
  for (const unit of MICRONUTRIENT_UNITS) {
    const v = get(unit);
    if (v !== undefined) micros[unit] = v;
  }
  const totalSugar = get("g_total_sugar") ?? get("g_sugar");
  return {
    kcal: get("kcal"),
    proteinG: get("g_protein"),
    fatG: get("g_fat"),
    carbG: get("g_carbohydrate"),
    fiberG: get("g_fiber"),
    saturatedFatG: get("g_saturated_fat"),
    saltG: get("g_salt"),
    totalSugarG: totalSugar,
    addedSugarG: get("g_added_sugar"),
    micros: Object.keys(micros).length > 0 ? micros : undefined,
  };
}

export interface HealthScoreV2Options {
  /** Overstyr beregningstidspunktet (determinisme i tester). Default er faktisk tidspunkt. */
  computedAt?: string;
}

/**
 * Beregner `health@1.3.0` for én ingrediens. Kaster ikke på manglende data – manglende komponenter
 * senker dekning/confidence og merkes i forklaringen; manglende negative næringsstoff antas ALDRI 0.
 */
export function healthScoreV2(
  input: IngredientScoringInput,
  options: HealthScoreV2Options = {},
): Score {
  const { ingredient } = input;
  const byUnit = selectV2Nutrients(input);
  const presentUnits = new Set(byUnit.keys());
  const profile = profileFromUnitMap(byUnit);
  // Matgruppe-delskåren D (kostråd-samsvar): fra ingrediensens kategori + kuratert forfining (ADR 0108).
  const fga = mapFoodGroupAlignment(ingredient.category, foodGroupRefinementFor(ingredient.id));
  const computation = computeHealthV2(profile, presentUnits, {
    value: fga.value,
    note: fga.note,
    confidence: fga.confidence,
  });

  const factors: ScoreFactor[] = [];
  const usedEvidenceIds: string[] = [];
  const usedConfidences: number[] = [];
  const caveats: string[] = [];

  for (const sub of computation.subscores) {
    if (sub.value === null) {
      caveats.push(`${sub.label}: ${sub.reason ?? "ikke tilgjengelig"}`);
      factors.push({
        label: sub.label,
        contribution: 0,
        weight: sub.weight / HEALTH_V2_INSCOPE_WEIGHT_TOTAL,
        evidenceIds: [],
        note: `Ikke tilgjengelig: ${sub.reason ?? ""}`,
      });
      continue;
    }
    const evidenceIds = sub.unitsUsed
      .map((u) => byUnit.get(u)?.evidenceId)
      .filter((id): id is string => id !== undefined);
    const confidences = sub.unitsUsed
      .map((u) => byUnit.get(u)?.confidence)
      .filter((c): c is number => c !== undefined);
    // Matgruppe-delskåren D har ingen evidens-enheter; ta med klassifiseringssikkerheten direkte.
    if (sub.confidence !== undefined) confidences.push(sub.confidence);
    usedEvidenceIds.push(...evidenceIds);
    usedConfidences.push(...confidences);
    const share = computation.availableWeight > 0 ? sub.weight / computation.availableWeight : 0;
    factors.push({
      label: sub.label,
      contribution: share * sub.value,
      value: sub.value,
      weight: sub.weight / HEALTH_V2_INSCOPE_WEIGHT_TOTAL,
      evidenceIds,
      note: `Delskår ${sub.value.toFixed(1)}/100 (${sub.note}); renormalisert andel ${(share * 100).toFixed(0)} %`,
    });
  }

  const coverage = computation.availableWeight / HEALTH_V2_INSCOPE_WEIGHT_TOTAL;
  const avgEvidenceConfidence = usedConfidences.length === 0 ? 0 : avg(usedConfidences);
  const proxyFactor = computation.usedAddedSugarProxy ? ADDED_SUGAR_PROXY_CONFIDENCE_FACTOR : 1;
  const confidence = clamp(coverage * avgEvidenceConfidence * proxyFactor, 0, 1);

  if (!computation.available) {
    caveats.push("Ingen helsedata funnet – dette er ikke en reell vurdering, bare en plassholder.");
  } else if (coverage < 1) {
    caveats.push("Vi har data for bare deler av næringsprofilen, så vurderingen er ufullstendig.");
  }
  if (computation.usedAddedSugarProxy) {
    caveats.push(
      "Tilsatt sukker mangler i kilden; totalt sukker er brukt som svakere proxy (lavere confidence).",
    );
  }
  caveats.push(HEALTH_V2_NOT_SCORED_CAVEAT(HEALTH_V2_NOT_SCORED));
  caveats.push(
    "Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige og kalibrerbare.",
  );
  if (ingredient.isExampleData) caveats.push("Eksempeldata – ikke en reell vurdering.");

  const explanation: ScoreExplanation = {
    summary: `Helseskår (health@1.3.0, nutrient profiling + kostråd-matgruppe) fra ${computation.availableWeight} av ${HEALTH_V2_INSCOPE_WEIGHT_TOTAL} databærende vektpoeng.`,
    factors,
    evidenceIds: usedEvidenceIds,
    caveats,
  };

  return Score.parse({
    subjectType: "ingredient",
    subjectId: ingredient.id,
    dimension: "health",
    basis: "per_100g",
    value: computation.value,
    confidence,
    formulaVersion: FORMULA_VERSIONS.healthV2,
    dataVersion: HEALTH_V2_DATA_VERSION,
    computedAt: options.computedAt ?? new Date().toISOString(),
    explanation,
    isExampleData: ingredient.isExampleData,
  });
}
