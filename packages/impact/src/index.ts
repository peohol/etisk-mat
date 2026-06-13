import { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import type { SourceMetadata } from "@etisk-mat/domain";
import {
  mapDeforestationRisk,
  mapFishWelfareRubric,
  mapHenWelfareRubric,
  type DeforestationRisk,
} from "@etisk-mat/scoring";

// Lite, KILDEBELAGT utvalg av miljø- (Poore & Nemecek 2018) og dyrevelferdstall
// (Veterinærinstituttets Fiskehelserapport 2025). Kildene er menneskelig godkjent (se
// docs/source-policy/reviews/). Tallene er transkribert MANUELT fra de opplastede originalfilene i
// `sources/` (se `sources/README.md`) – ingen API/crawling.
//
// Miljø: per-kg-snitt («Mean») fra Poore & Nemecek datasett S2, arket «Results - Retail Weight»
// (`sources/poore-nemecek-2018-dataset-s2-results.xls`). Velferd: avledet av Fiskehelserapporten
// 2025 (s. 7–8). Eksakte rader/sider er sitert i hvert `claim`. wq_*-avbildningen (rå funn → delskår)
// er fortsatt FORELØPIG/konservativ og ikke en ratifisert rubrikk – se review-doc.
//
// Delt pakke (ADR 0069): både web-appen og pipelinen (worker) bruker disse kildebelagte bevisene, så
// de bor her i stedet for i apps/web. Web re-eksporterer for bakoverkompatibilitet.

const TS = "2026-06-10T00:00:00.000Z";

/** Felles kildemetadata for Poore & Nemecek (peker på den godkjente SourceRecord-en). */
function pooreNemecekSource(id: string): SourceMetadata {
  return {
    id,
    sourceRecordId: "src-poore-nemecek-2018",
    sourceType: "scientific_publication",
    title: "Poore & Nemecek (2018), Science 360:987–992",
    url: "https://www.science.org/doi/10.1126/science.aaq0216",
    publishedAt: "2018-06-01",
    retrievedAt: TS,
    retrievalMethod: "manual",
    reliabilityTier: "high",
    sourceVersion: "Datasett S2, «Results - Retail Weight», Mean",
    license:
      "Faktatall gjengitt med kildehenvisning (DOI 10.1126/science.aaq0216), transkribert fra sources/poore-nemecek-2018-dataset-s2-results.xls.",
  };
}

/** Felles kildemetadata for Veterinærinstituttets Fiskehelserapport. */
function fiskehelseSource(id: string): SourceMetadata {
  return {
    id,
    sourceRecordId: "src-veterinaerinstituttet-fiskehelse",
    sourceType: "scientific_publication",
    title: "Veterinærinstituttet – Fiskehelserapporten 2025",
    url: "https://www.vetinst.no/rapporter-og-publikasjoner/rapporter/2025/fiskehelserapporten-2025",
    publishedAt: "2025-01-01",
    retrievedAt: TS,
    retrievalMethod: "manual",
    sourceVersion: "Fiskehelserapporten 2025, s. 7–8",
    reliabilityTier: "high",
    license: "Faktatall (dødelighet/velferdshendelser) gjengitt med sporbar sitering (rapport + årgang + side).",
  };
}

const VERIFY_ENV =
  "Globalt snitt (Mean) fra Poore & Nemecek 2018, datasett S2 «Results - Retail Weight». Globale snitt; norsk kontekst må vurderes per vare.";

interface EnvRow {
  ingredientId: string;
  /** kg CO2e per kg produkt (globalt snitt). */
  kgCo2ePerKg: number;
  /** m² landareal per kg produkt per år (globalt snitt). */
  m2LandPerKg: number;
  /** g SO2-ekv per kg (forsuring, globalt snitt). */
  gSo2ePerKg: number;
  /** g PO4-ekv per kg (eutrofiering, globalt snitt). */
  gPo4ePerKg: number;
  /** L-ekv per kg (knapphetsvektet vann / stress-weighted water, globalt snitt). */
  lWaterScarcityPerKg: number;
  label: string;
}

// Verifiserte snitt-verdier (Mean) fra P&N datasett S2, «Results - Retail Weight»: klima, areal,
// forsuring (g SO2eq), eutrofiering (g PO4eq) og knapphetsvektet vann (Stress-Weighted Water Use).
// Radnavnet i datasettet er oppgitt per linje.
const ENV_ROWS: EnvRow[] = [
  { ingredientId: "ing-mvt-rode-linser", label: "Belgvekster/linser (Other Pulses)", kgCo2ePerKg: 1.79, m2LandPerKg: 15.57, gSo2ePerKg: 22.07, gPo4ePerKg: 17.08, lWaterScarcityPerKg: 22477.4 },
  { ingredientId: "ing-mvt-gulrot", label: "Rotgrønnsaker (Root Vegetables)", kgCo2ePerKg: 0.43, m2LandPerKg: 0.33, gSo2ePerKg: 2.9, gPo4ePerKg: 1.61, lWaterScarcityPerKg: 929.2 },
  { ingredientId: "ing-mvt-tofu", label: "Tofu", kgCo2ePerKg: 3.16, m2LandPerKg: 3.52, gSo2ePerKg: 6.7, gPo4ePerKg: 6.16, lWaterScarcityPerKg: 5113.2 },
  { ingredientId: "ing-mvt-rapsolje", label: "Rapsolje (Rapeseed Oil)", kgCo2ePerKg: 3.77, m2LandPerKg: 10.63, gSo2ePerKg: 28.51, gPo4ePerKg: 19.19, lWaterScarcityPerKg: 10593.7 },
  { ingredientId: "ing-oppdrettslaks", label: "Oppdrettsfisk (Fish, farmed)", kgCo2ePerKg: 13.63, m2LandPerKg: 8.41, gSo2ePerKg: 65.91, gPo4ePerKg: 235.12, lWaterScarcityPerKg: 41572.2 },
];

/** Bygger klima-, areal-, forsurings- og eutrofieringsbevis (per kg) for én ingrediens fra en P&N-rad. */
function buildEnvironmentEvidence(row: EnvRow): EvidenceItem[] {
  const extra: [string, "g_so2e" | "g_po4e" | "l_water_scarcity", number, string][] = [
    ["so2e", "g_so2e", row.gSo2ePerKg, `${row.gSo2ePerKg} g SO2e per kg (forsuring)`],
    ["po4e", "g_po4e", row.gPo4ePerKg, `${row.gPo4ePerKg} g PO4e per kg (eutrofiering)`],
    ["watersc", "l_water_scarcity", row.lWaterScarcityPerKg, `${row.lWaterScarcityPerKg} L-ekv per kg (knapphetsvektet vann)`],
  ];
  return [
    ...extra.map(([key, unit, value, label]) =>
      EvidenceItem.parse({
        id: `ev-pn-${key}-${row.ingredientId}`,
        subjectType: "ingredient",
        subjectId: row.ingredientId,
        claim: `${row.label}: ${label} (Poore & Nemecek 2018, globalt snitt)`,
        dimension: "environment",
        value,
        valueUnit: unit,
        valueBasis: "per_kg",
        source: pooreNemecekSource(`srcm-pn-${key}-${row.ingredientId}`),
        confidence: 0.8,
        retrievedAt: TS,
        notes: VERIFY_ENV,
      }),
    ),
    EvidenceItem.parse({
      id: `ev-pn-co2e-${row.ingredientId}`,
      subjectType: "ingredient",
      subjectId: row.ingredientId,
      claim: `${row.label}: ${row.kgCo2ePerKg} kg CO2e per kg (Poore & Nemecek 2018, globalt snitt)`,
      dimension: "environment",
      value: row.kgCo2ePerKg,
      valueUnit: "kg_co2e",
      valueBasis: "per_kg",
      source: pooreNemecekSource(`srcm-pn-co2e-${row.ingredientId}`),
      confidence: 0.8,
      retrievedAt: TS,
      notes: VERIFY_ENV,
    }),
    EvidenceItem.parse({
      id: `ev-pn-land-${row.ingredientId}`,
      subjectType: "ingredient",
      subjectId: row.ingredientId,
      claim: `${row.label}: ${row.m2LandPerKg} m² land per kg/år (Poore & Nemecek 2018, globalt snitt)`,
      dimension: "environment",
      value: row.m2LandPerKg,
      valueUnit: "m2_land",
      valueBasis: "per_kg",
      source: pooreNemecekSource(`srcm-pn-land-${row.ingredientId}`),
      confidence: 0.8,
      retrievedAt: TS,
      notes: VERIFY_ENV,
    }),
  ];
}

/** Miljøbevis (per kg) fra Poore & Nemecek for demo-ingrediensene (Matvaretabellen-ids) + oppdrettslaks. */
export const pooreNemecekEnvironmentEvidence: EvidenceItem[] = ENV_ROWS.flatMap(buildEnvironmentEvidence);

/** Miljøbevis (P&N) per ingrediens-id (Matvaretabellen-ids) – for pipelinens skåringssteg (ADR 0069). */
export const pooreNemecekEnvironmentEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> =
  new Map(ENV_ROWS.map((row) => [row.ingredientId, buildEnvironmentEvidence(row)] as const));

// Samme P&N-snitt avbildet på EKSEMPEL-ingrediensenes ids (apps/web/src/data/ingredients.ts), slik at
// eksempel-oppskriftene også får reelle miljøskårer. Havre = «Oatmeal», egg = «Eggs».
const EXAMPLE_ENV_ROWS: EnvRow[] = [
  { ingredientId: "ing-havregryn", label: "Havregryn (Oatmeal)", kgCo2ePerKg: 2.48, m2LandPerKg: 7.6, gSo2ePerKg: 10.68, gPo4ePerKg: 11.23, lWaterScarcityPerKg: 18786.2 },
  { ingredientId: "ing-gulrot", label: "Rotgrønnsaker (Root Vegetables)", kgCo2ePerKg: 0.43, m2LandPerKg: 0.33, gSo2ePerKg: 2.9, gPo4ePerKg: 1.61, lWaterScarcityPerKg: 929.2 },
  { ingredientId: "ing-rode-linser", label: "Belgvekster/linser (Other Pulses)", kgCo2ePerKg: 1.79, m2LandPerKg: 15.57, gSo2ePerKg: 22.07, gPo4ePerKg: 17.08, lWaterScarcityPerKg: 22477.4 },
  { ingredientId: "ing-rapsolje", label: "Rapsolje (Rapeseed Oil)", kgCo2ePerKg: 3.77, m2LandPerKg: 10.63, gSo2ePerKg: 28.51, gPo4ePerKg: 19.19, lWaterScarcityPerKg: 10593.7 },
  { ingredientId: "ing-egg", label: "Egg (Eggs)", kgCo2ePerKg: 4.67, m2LandPerKg: 6.27, gSo2ePerKg: 53.67, gPo4ePerKg: 21.76, lWaterScarcityPerKg: 17982.7 },
];

/** Miljøbevis per eksempel-ingrediens-id (for eksempel-oppskriftene). */
export const exampleEnvironmentEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> = new Map(
  EXAMPLE_ENV_ROWS.map((row) => [row.ingredientId, buildEnvironmentEvidence(row)] as const),
);

/** Kildemetadata (Poore & Nemecek) for attribution i visningen. */
export const pooreNemecekSourceMeta = pooreNemecekSource("srcm-pn-attribution");

/** Felles kildemetadata for AGRIBALYSE (peker på den godkjente SourceRecord-en). */
function agribalyseSource(id: string): SourceMetadata {
  return {
    id,
    sourceRecordId: "src-agribalyse",
    sourceType: "database",
    title: "Source ADEME, données AGRIBALYSE v3.2",
    url: "https://doc.agribalyse.fr/documentation-en/agribalyse-data/data-access",
    publishedAt: "2025-08-01",
    retrievedAt: TS,
    retrievalMethod: "manual",
    sourceVersion: "AGRIBALYSE v3.2, ark «Synthese», EF 3.1 – Écotoxicité eau douce (CTUe/kg)",
    reliabilityTier: "medium",
    license:
      "Etalab Open License (kommersiell bruk tillatt med attribusjon «Source ADEME, données AGRIBALYSE v3.2»). Transkribert manuelt fra sources/agribalyse/.",
  };
}

const VERIFY_ECOTOX =
  "Ferskvanns-økotoksisitet (CTUe/kg, EF 3.1) fra AGRIBALYSE v3.2 «Synthese» (rå vare). Fransk/EU " +
  "produksjonskontekst – norsk overførbarhet må vurderes per vare.";

interface EcotoxRow {
  ingredientId: string;
  /** Ferskvanns-økotoksisitet (CTUe per kg produkt). */
  ctuePerKg: number;
  /** AGRIBALYSE-radnavn (fransk) for sporbarhet. */
  agbName: string;
}

// Verifiserte CTUe/kg fra AGRIBALYSE v3.2 «Synthese» (rå varianter). Demo-ids (Matvaretabellen) +
// eksempel-ids speiler samme vare. Radnavnet er oppgitt for sporbarhet.
const ECOTOX_ROWS: EcotoxRow[] = [
  { ingredientId: "ing-mvt-rode-linser", ctuePerKg: 139, agbName: "Lentille, sèche" },
  { ingredientId: "ing-mvt-gulrot", ctuePerKg: 18.2, agbName: "Carotte, crue" },
  { ingredientId: "ing-mvt-tofu", ctuePerKg: 6.34, agbName: "Tofu, nature" },
  { ingredientId: "ing-mvt-rapsolje", ctuePerKg: 47.2, agbName: "Huile de colza" },
  { ingredientId: "ing-oppdrettslaks", ctuePerKg: 102, agbName: "Saumon, cru, élevage" },
  { ingredientId: "ing-havregryn", ctuePerKg: 12.5, agbName: "Flocon d'avoine" },
  { ingredientId: "ing-gulrot", ctuePerKg: 18.2, agbName: "Carotte, crue" },
  { ingredientId: "ing-rode-linser", ctuePerKg: 139, agbName: "Lentille, sèche" },
  { ingredientId: "ing-rapsolje", ctuePerKg: 47.2, agbName: "Huile de colza" },
  { ingredientId: "ing-egg", ctuePerKg: 61.4, agbName: "Oeuf, cru" },
];

function buildEcotoxEvidence(row: EcotoxRow): EvidenceItem {
  return EvidenceItem.parse({
    id: `ev-agb-ecotox-${row.ingredientId}`,
    subjectType: "ingredient",
    subjectId: row.ingredientId,
    claim: `${row.agbName}: ${row.ctuePerKg} CTUe per kg (ferskvanns-økotoksisitet, AGRIBALYSE v3.2)`,
    dimension: "environment",
    value: row.ctuePerKg,
    valueUnit: "ctue_ecotox",
    valueBasis: "per_kg",
    source: agribalyseSource(`srcm-agb-ecotox-${row.ingredientId}`),
    confidence: 0.7,
    retrievedAt: TS,
    notes: VERIFY_ECOTOX,
  });
}

/** Økotoksisitetsbevis (CTUe/kg) per ingrediens-id, fra AGRIBALYSE v3.2. */
export const agribalyseEcotoxEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> = new Map(
  ECOTOX_ROWS.map((row) => [row.ingredientId, [buildEcotoxEvidence(row)]] as const),
);

/** Alle AGRIBALYSE-økotoksisitetsbevis (flat), for aggregering i faktaskårene. */
export const agribalyseEcotoxEvidence: EvidenceItem[] = ECOTOX_ROWS.map(buildEcotoxEvidence);

/** Felles kildemetadata for DeDuCE (peker på den godkjente SourceRecord-en). */
function deduceSource(id: string): SourceMetadata {
  return {
    id,
    sourceRecordId: "src-deduce-deforestation",
    sourceType: "scientific_publication",
    title: "Singh & Persson (2026), DeDuCE (Zenodo 18953516)",
    url: "https://zenodo.org/records/18953516",
    publishedAt: "2026-01-01",
    retrievedAt: TS,
    retrievalMethod: "manual",
    sourceVersion: "DeDuCE v2.1 – avskogingsattribusjon per vare (risikorangering)",
    reliabilityTier: "medium",
    license: "CC BY 4.0. Risikorangering avledet fra DeDuCE; transkribert fra sources/zenodo/.",
  };
}

const VERIFY_BIO =
  "Avskogings-RISIKOFLAGG (ikke per-kg) avledet fra DeDuCE-rangeringen av varedrevet avskoging. " +
  "Foreløpig/konservativ tier; lav confidence.";

interface BioRow {
  ingredientId: string;
  risk: DeforestationRisk;
  /** Råvaren risikoen knyttes til (for sporbarhet). */
  commodity: string;
}

// Avskogings-risikotier per ingrediens (vare→risiko fra DeDuCE-rangeringen). Animalske produkter med
// soyafôr får «moderate» (indirekte risiko som datasettets fysiske modell ikke fanger direkte).
const BIO_ROWS: BioRow[] = [
  { ingredientId: "ing-mvt-tofu", risk: "very_high", commodity: "soya" },
  { ingredientId: "ing-mvt-rode-linser", risk: "low", commodity: "belgvekster (temperert)" },
  { ingredientId: "ing-mvt-gulrot", risk: "low", commodity: "rotgrønnsaker" },
  { ingredientId: "ing-mvt-rapsolje", risk: "low", commodity: "raps" },
  { ingredientId: "ing-oppdrettslaks", risk: "moderate", commodity: "oppdrettsfisk (soyafôr, indirekte)" },
  { ingredientId: "ing-havregryn", risk: "low", commodity: "havre" },
  { ingredientId: "ing-gulrot", risk: "low", commodity: "rotgrønnsaker" },
  { ingredientId: "ing-rode-linser", risk: "low", commodity: "belgvekster (temperert)" },
  { ingredientId: "ing-rapsolje", risk: "low", commodity: "raps" },
  { ingredientId: "ing-egg", risk: "moderate", commodity: "egg (soyafôr, indirekte)" },
];

function buildBiodiversityEvidence(row: BioRow): EvidenceItem {
  const mapped = mapDeforestationRisk(row.risk);
  return EvidenceItem.parse({
    id: `ev-deduce-bio-${row.ingredientId}`,
    subjectType: "ingredient",
    subjectId: row.ingredientId,
    claim: `${row.commodity}: avskogingsrisiko ${row.risk} → ${mapped.value}/100 (${mapped.rationale})`,
    dimension: "environment",
    value: mapped.value,
    valueUnit: "biodiversity_risk",
    valueBasis: "absolute",
    source: deduceSource(`srcm-deduce-bio-${row.ingredientId}`),
    confidence: 0.3,
    retrievedAt: TS,
    notes: VERIFY_BIO,
  });
}

/** Biodiversitets-/avskogingsbevis per ingrediens-id (DeDuCE-risikoflagg). */
export const deduceBiodiversityEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> = new Map(
  BIO_ROWS.map((row) => [row.ingredientId, [buildBiodiversityEvidence(row)]] as const),
);

/** Alle DeDuCE-biodiversitetsbevis (flat), for aggregering i faktaskårene. */
export const deduceBiodiversityEvidence: EvidenceItem[] = BIO_ROWS.map(buildBiodiversityEvidence);

/** Eksempel-ingrediens for å vise dyrevelferd: norsk oppdrettslaks. */
export const oppdrettslaksIngredient: Ingredient = Ingredient.parse({
  id: "ing-oppdrettslaks",
  canonicalName: "Oppdrettslaks",
  slug: "oppdrettslaks",
  category: "fisk_skalldyr",
  description: "Norsk oppdrettslaks (Atlantisk laks, sjøfase). Eksempeldata for velferds-/miljødemo.",
  isExampleData: true,
  createdAt: TS,
  updatedAt: TS,
});

// Velferdsavbildning via den GODKJENTE rubrikken welfare-rubric@0.1.0 (ADR 0038), ikke lenger
// hardkodet. Rådatum: Fiskehelserapporten 2025 (s. 7–8) – 14,2 % beregnet dødelighetsrisiko for laks
// i sjøfasen (54,8 mill. døde laks) + omfattende avlusing. Rubrikken avbilder dette konservativt til
// de fem wq_*-delskårene. Det RÅ dødelighetstallet er verifisert mot kilden; rubrikken er en tidlig
// (0.1.0) vedtatt versjon, derfor moderat confidence.
const SEA_PHASE_MORTALITY_PCT_2025 = 14.2;
const welfareRubric = mapFishWelfareRubric({
  seaPhaseMortalityPct: SEA_PHASE_MORTALITY_PCT_2025,
  stressfulDelousing: true,
});
const WELFARE_NOTE =
  `Avbildet med ${welfareRubric.formulaVersion} fra Fiskehelserapporten 2025 (sjøfasedødelighet ` +
  `${SEA_PHASE_MORTALITY_PCT_2025} %). Konservativ (streng fiskemodell); tidlig versjon av rubrikken.`;

/** Dyrevelferdsbevis (wq_*, [0,100]) for oppdrettslaks – fra welfare-rubric@0.1.0. */
export const fiskehelseWelfareEvidence: EvidenceItem[] = welfareRubric.subscores.map((row) =>
  EvidenceItem.parse({
    id: `ev-fhr-${row.unit}`,
    subjectType: "ingredient",
    subjectId: "ing-oppdrettslaks",
    claim: `Oppdrettslaks ${row.unit} = ${row.value}/100: ${row.rationale} (Fiskehelserapporten 2025, s. 7–8)`,
    dimension: "welfare",
    value: row.value,
    valueUnit: row.unit,
    valueBasis: "absolute",
    source: fiskehelseSource(`srcm-fhr-${row.unit}`),
    confidence: 0.4,
    retrievedAt: TS,
    notes: WELFARE_NOTE,
  }),
);

/** Felles kildemetadata for Animalia «Kjøttets tilstand» (peker på den godkjente SourceRecord-en). */
function animaliaSource(id: string): SourceMetadata {
  return {
    id,
    sourceRecordId: "src-animalia-kjottets-tilstand",
    sourceType: "scientific_publication",
    title: "Animalia – Kjøttets tilstand 2025",
    url: "https://www.animalia.no/no/dyr/kjottets-tilstand/",
    publishedAt: "2025-10-01",
    retrievedAt: TS,
    retrievalMethod: "manual",
    sourceVersion: "Kjøttets tilstand 2025, kap. 1.4/2.4/3 (verpehøns)",
    reliabilityTier: "high",
    license: "Faktatall (velferdsindikatorer) gjengitt med sporbar sitering (rapport + årgang + kapittel).",
  };
}

// Verpehøne-velferd via rubrikken welfare-rubric-hen@0.1.0 (ADR 0041). Forankret på verifiserbare
// norske velferdsfakta fra Animalia 2025: forbud mot tradisjonelle bur (fra 2012) → frittgående/
// miljøinnredning; DVP verpehøns fra 2020; svært god fjørfehelse med lavt legemiddelforbruk. Animalia
// beregner IKKE verpehøne-dødelighet (16–71 uker), så wq_health er kvalitativt forankret. Konservativ,
// foreløpig rubrikk → moderat confidence.
const henWelfareRubric = mapHenWelfareRubric({ cageFree: true, dvpEnrolled: true });
const HEN_WELFARE_NOTE =
  `Avbildet med ${henWelfareRubric.formulaVersion} fra Animalia «Kjøttets tilstand 2025» ` +
  "(bur-forbud, DVP verpehøns, fjørfehelse). Kvalitativt forankret/konservativ; tidlig rubrikk.";

/** Dyrevelferdsbevis (wq_*, [0,100]) for egg/verpehøns – fra welfare-rubric-hen@0.1.0. */
export const animaliaHenWelfareEvidence: EvidenceItem[] = henWelfareRubric.subscores.map((row) =>
  EvidenceItem.parse({
    id: `ev-animalia-egg-${row.unit}`,
    subjectType: "ingredient",
    subjectId: "ing-egg",
    claim: `Egg (verpehøns) ${row.unit} = ${row.value}/100: ${row.rationale} (Animalia 2025)`,
    dimension: "welfare",
    value: row.value,
    valueUnit: row.unit,
    valueBasis: "absolute",
    source: animaliaSource(`srcm-animalia-egg-${row.unit}`),
    confidence: 0.35,
    retrievedAt: TS,
    notes: HEN_WELFARE_NOTE,
  }),
);

/**
 * Alle kildebelagte eksempel-bevis per ingrediens-id (miljø + dyrevelferd), for eksempel-oppskriftene.
 * Slår sammen P&N-miljøbevis og Animalia-velferdsbevis (egg) per ingrediens.
 */
export const exampleSourcedEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> = (() => {
  const map = new Map<string, EvidenceItem[]>();
  for (const [id, evidence] of exampleEnvironmentEvidenceByIngredientId) {
    map.set(id, [...evidence]);
  }
  // AGRIBALYSE-økotoksisitet per ingrediens (der vi har den).
  for (const [id, evidence] of agribalyseEcotoxEvidenceByIngredientId) {
    if (map.has(id)) map.set(id, [...(map.get(id) ?? []), ...evidence]);
  }
  // DeDuCE-biodiversitets-risikoflagg per ingrediens (der vi har det).
  for (const [id, evidence] of deduceBiodiversityEvidenceByIngredientId) {
    if (map.has(id)) map.set(id, [...(map.get(id) ?? []), ...evidence]);
  }
  map.set("ing-egg", [...(map.get("ing-egg") ?? []), ...animaliaHenWelfareEvidence]);
  return map;
})();

/**
 * Alt kildebelagt MILJØbevis per Matvaretabellen-ingrediens-id (P&N + AGRIBALYSE + DeDuCE), for
 * pipelinens skåringssteg (ADR 0069). Kun `ing-mvt-*`-ids (korpuset pipelinen bruker).
 */
export const pipelineEnvironmentEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> = (() => {
  const map = new Map<string, EvidenceItem[]>();
  const add = (id: string, evidence: readonly EvidenceItem[]) => {
    if (!id.startsWith("ing-mvt-")) return;
    map.set(id, [...(map.get(id) ?? []), ...evidence]);
  };
  for (const [id, evidence] of pooreNemecekEnvironmentEvidenceByIngredientId) add(id, evidence);
  for (const [id, evidence] of agribalyseEcotoxEvidenceByIngredientId) add(id, evidence);
  for (const [id, evidence] of deduceBiodiversityEvidenceByIngredientId) add(id, evidence);
  return map;
})();
