import { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import type { SourceMetadata } from "@etisk-mat/domain";

// Lite, KILDEBELAGT utvalg av miljø- (Poore & Nemecek 2018) og dyrevelferdstall
// (Veterinærinstituttets Fiskehelserapport 2025). Kildene er menneskelig godkjent (se
// docs/source-policy/reviews/). Tallene er transkribert MANUELT fra de opplastede originalfilene i
// `sources/` (se `sources/README.md`) – ingen API/crawling.
//
// Miljø: per-kg-snitt («Mean») fra Poore & Nemecek datasett S2, arket «Results - Retail Weight»
// (`sources/poore-nemecek-2018-dataset-s2-results.xls`). Velferd: avledet av Fiskehelserapporten
// 2025 (s. 7–8). Eksakte rader/sider er sitert i hvert `claim`. wq_*-avbildningen (rå funn → delskår)
// er fortsatt FORELØPIG/konservativ og ikke en ratifisert rubrikk – se review-doc.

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
  label: string;
}

// Verifiserte snitt-verdier (Mean) fra P&N datasett S2, «Results - Retail Weight». Klima og areal er
// de mest robuste/siterte indikatorene; vann (med knapphetsvekting) utelates bevisst til en egen,
// vektet kilde finnes. Radnavnet i datasettet er oppgitt per linje.
const ENV_ROWS: EnvRow[] = [
  // «Other Pulses» (linser er belgvekster): Mean GHG 1.79, land 15.57.
  { ingredientId: "ing-mvt-rode-linser", label: "Belgvekster/linser (Other Pulses)", kgCo2ePerKg: 1.79, m2LandPerKg: 15.57 },
  // «Root Vegetables»: Mean GHG 0.43, land 0.33.
  { ingredientId: "ing-mvt-gulrot", label: "Rotgrønnsaker (Root Vegetables)", kgCo2ePerKg: 0.43, m2LandPerKg: 0.33 },
  // «Tofu»: Mean GHG 3.16, land 3.52.
  { ingredientId: "ing-mvt-tofu", label: "Tofu", kgCo2ePerKg: 3.16, m2LandPerKg: 3.52 },
  // «Rapeseed Oil»: Mean GHG 3.77, land 10.63.
  { ingredientId: "ing-mvt-rapsolje", label: "Rapsolje (Rapeseed Oil)", kgCo2ePerKg: 3.77, m2LandPerKg: 10.63 },
  // «Fish (farmed)»: Mean GHG 13.63, land 8.41.
  { ingredientId: "ing-oppdrettslaks", label: "Oppdrettsfisk (Fish, farmed)", kgCo2ePerKg: 13.63, m2LandPerKg: 8.41 },
];

/** Bygger klima- og arealbevis (per kg) for én ingrediens fra en P&N-rad. */
function buildEnvironmentEvidence(row: EnvRow): EvidenceItem[] {
  return [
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

// Samme P&N-snitt avbildet på EKSEMPEL-ingrediensenes ids (apps/web/src/data/ingredients.ts), slik at
// eksempel-oppskriftene også får reelle miljøskårer. Havre = «Oatmeal», egg = «Eggs».
const EXAMPLE_ENV_ROWS: EnvRow[] = [
  { ingredientId: "ing-havregryn", label: "Havregryn (Oatmeal)", kgCo2ePerKg: 2.48, m2LandPerKg: 7.6 },
  { ingredientId: "ing-gulrot", label: "Rotgrønnsaker (Root Vegetables)", kgCo2ePerKg: 0.43, m2LandPerKg: 0.33 },
  { ingredientId: "ing-rode-linser", label: "Belgvekster/linser (Other Pulses)", kgCo2ePerKg: 1.79, m2LandPerKg: 15.57 },
  { ingredientId: "ing-rapsolje", label: "Rapsolje (Rapeseed Oil)", kgCo2ePerKg: 3.77, m2LandPerKg: 10.63 },
  { ingredientId: "ing-egg", label: "Egg (Eggs)", kgCo2ePerKg: 4.67, m2LandPerKg: 6.27 },
];

/** Miljøbevis per eksempel-ingrediens-id (for eksempel-oppskriftene). */
export const exampleEnvironmentEvidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]> = new Map(
  EXAMPLE_ENV_ROWS.map((row) => [row.ingredientId, buildEnvironmentEvidence(row)] as const),
);

/** Kildemetadata (Poore & Nemecek) for attribution i visningen. */
export const pooreNemecekSourceMeta = pooreNemecekSource("srcm-pn-attribution");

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

// PROVISORISK velferdsavbildning (se docs/source-policy/reviews/veterinaerinstituttet-fiskehelse.md):
// Fiskehelserapporten 2025 (s. 7–8) oppgir 14,2 % beregnet dødelighetsrisiko for laks i sjøfasen
// (54,8 mill. døde laks) og omfattende velferdshendelser (håndtering, avlusing). Welfare@1.0.0
// konsumerer wq_*-delvurderinger i [0,100], så vi MÅ avbilde de rå funnene til delskårer.
// Avbildningen er KONSERVATIV (godkjent streng fiskemodell) og FORELØPIG – selve rubrikken
// (dødelighet/avlusing → wq_*) er ikke ratifisert. De rå tallene er verifisert mot kilden;
// usikkerheten ligger i mappingen, derfor moderat confidence + forbehold på hvert bevis.
const WELFARE_NOTE =
  "Provisorisk avbildning fra Fiskehelserapportens funn (dødelighet/velferdshendelser) til wq_*-delskår; " +
  "konservativ (streng fiskemodell). Rubrikken er ikke endelig vedtatt – verifiseres/ratifiseres.";

interface WqRow {
  unit: "wq_feeding" | "wq_environment" | "wq_health" | "wq_behaviour" | "wq_slaughter";
  value: number;
  rationale: string;
}

const WQ_ROWS: WqRow[] = [
  { unit: "wq_health", value: 25, rationale: "Høy sjøfasedødelighet (14,2 % laks, 2025) og sykdoms-/skadebyrde" },
  { unit: "wq_environment", value: 35, rationale: "Sjømerd: vannkvalitet, lakselus, tetthet" },
  { unit: "wq_behaviour", value: 40, rationale: "Begrenset naturlig atferd i merd" },
  { unit: "wq_slaughter", value: 45, rationale: "Håndtering/avlusing og slaktemetode som velferdsrisiko" },
  { unit: "wq_feeding", value: 55, rationale: "Fôring i hovedsak ivaretatt" },
];

/** Dyrevelferdsbevis (wq_*, [0,100]) for oppdrettslaks – provisorisk, konservativ avbildning. */
export const fiskehelseWelfareEvidence: EvidenceItem[] = WQ_ROWS.map((row) =>
  EvidenceItem.parse({
    id: `ev-fhr-${row.unit}`,
    subjectType: "ingredient",
    subjectId: "ing-oppdrettslaks",
    claim: `Oppdrettslaks ${row.unit} ≈ ${row.value}/100: ${row.rationale} (Fiskehelserapporten 2025, s. 7–8)`,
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
