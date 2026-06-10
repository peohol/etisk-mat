import { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import type { SourceMetadata } from "@etisk-mat/domain";

// Lite, KILDEBELAGT utvalg av miljø- (Poore & Nemecek 2018) og dyrevelferdstall
// (Veterinærinstituttets Fiskehelserapport). Kildene er menneskelig godkjent (se
// docs/source-policy/reviews/). Tallene er transkribert MANUELT – ingen API/crawling.
//
// VERIFISERINGSFORBEHOLD: Verdiene her er representative, mye-siterte tall lagt inn uten live
// tilgang til selve datasettet/rapporten i dette miljøet. Hvert bevis er derfor merket med lav/moderat
// confidence og en `notes`-påminnelse om at eksakt verdi (tabell/rad/årgang) skal verifiseres mot
// kilden før reell publisering. Strukturen er korrekt; tallene er «godt nok» for demo, ikke fasit.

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
    license:
      "Faktatall gjengitt med kildehenvisning (DOI 10.1126/science.aaq0216). Eksakt verdi må verifiseres mot supplementærdatasettet.",
  };
}

/** Felles kildemetadata for Veterinærinstituttets Fiskehelserapport. */
function fiskehelseSource(id: string): SourceMetadata {
  return {
    id,
    sourceRecordId: "src-veterinaerinstituttet-fiskehelse",
    sourceType: "scientific_publication",
    title: "Veterinærinstituttet – Fiskehelserapporten 2024",
    url: "https://www.vetinst.no/rapporter-og-publikasjoner/rapporter/2025/fiskehelserapporten-2024",
    publishedAt: "2025-03-01",
    retrievedAt: TS,
    retrievalMethod: "manual",
    reliabilityTier: "high",
    license: "Faktatall (dødelighet/velferdshendelser) gjengitt med sporbar sitering (rapport + årgang).",
  };
}

const VERIFY_ENV = "Representativt globalt snitt (Poore & Nemecek 2018); eksakt verdi verifiseres mot supplementærdata.";

interface EnvRow {
  ingredientId: string;
  /** kg CO2e per kg produkt (globalt snitt). */
  kgCo2ePerKg: number;
  /** m² landareal per kg produkt per år (globalt snitt). */
  m2LandPerKg: number;
  label: string;
}

// Globale snitt-verdier (P&N 2018). Klima og areal er de mest robuste/siterte indikatorene; vann
// (med knapphetsvekting) utelates bevisst til en egen, vektet kilde finnes.
const ENV_ROWS: EnvRow[] = [
  { ingredientId: "ing-mvt-rode-linser", label: "Belgvekster (linser)", kgCo2ePerKg: 0.9, m2LandPerKg: 3.4 },
  { ingredientId: "ing-mvt-gulrot", label: "Rotgrønnsaker (gulrot)", kgCo2ePerKg: 0.4, m2LandPerKg: 0.3 },
  { ingredientId: "ing-mvt-tofu", label: "Tofu (soya)", kgCo2ePerKg: 3.2, m2LandPerKg: 2.2 },
  { ingredientId: "ing-mvt-rapsolje", label: "Rapsolje", kgCo2ePerKg: 3.8, m2LandPerKg: 6.3 },
  { ingredientId: "ing-oppdrettslaks", label: "Oppdrettsfisk (laks)", kgCo2ePerKg: 5.1, m2LandPerKg: 3.7 },
];

/** Miljøbevis (per kg) fra Poore & Nemecek for demo-ingrediensene + oppdrettslaks. */
export const pooreNemecekEnvironmentEvidence: EvidenceItem[] = ENV_ROWS.flatMap((row) => [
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
    confidence: 0.6,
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
    confidence: 0.6,
    retrievedAt: TS,
    notes: VERIFY_ENV,
  }),
]);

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
// Fiskehelserapporten oppgir bl.a. ~15–16 % dødelighet i sjøfasen og omfattende velferdshendelser
// (håndtering, avlusing). Welfare@1.0.0 konsumerer wq_*-delvurderinger i [0,100], så vi MÅ avbilde de
// rå funnene til delskårer. Avbildningen under er KONSERVATIV (i tråd med den godkjente strenge
// fiskemodellen) og FORELØPIG – den endelige rubrikken (dødelighet/avlusing → wq_*) er ikke vedtatt.
// Derfor: moderat confidence og tydelig forbehold på hvert bevis.
const WELFARE_NOTE =
  "Provisorisk avbildning fra Fiskehelserapportens funn (dødelighet/velferdshendelser) til wq_*-delskår; " +
  "konservativ (streng fiskemodell). Rubrikken er ikke endelig vedtatt – verifiseres/ratifiseres.";

interface WqRow {
  unit: "wq_feeding" | "wq_environment" | "wq_health" | "wq_behaviour" | "wq_slaughter";
  value: number;
  rationale: string;
}

const WQ_ROWS: WqRow[] = [
  { unit: "wq_health", value: 25, rationale: "Høy sjøfasedødelighet (~15–16 %) og sykdoms-/skadebyrde" },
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
    claim: `Oppdrettslaks ${row.unit} ≈ ${row.value}/100: ${row.rationale} (Fiskehelserapporten 2024)`,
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
