import { z } from "zod";
import { Confidence, Id, IsoDateTime, SubjectType } from "./common";
import { SourceMetadata } from "./source";
import { ScoreDimension } from "./score";

/** Hva en tallverdi er målt per (grunnlag), slik at bevis kan kombineres riktig. */
export const EvidenceValueBasis = z.enum([
  "per_100g",
  "per_kg",
  "per_serving",
  "per_item",
  "absolute",
]);
export type EvidenceValueBasis = z.infer<typeof EvidenceValueBasis>;

/**
 * Kontrollert vokabular for enheter vi forventer tidlig. Bevisst ufullstendig –
 * målet er å fjerne ren fritekst som eneste struktur. Spesialtilfeller kan
 * suppleres med `valueUnitText`. `unknown` brukes når enheten ikke er fastsatt.
 * Se docs/adr/0010-evidence-value-units.md.
 */
export const EvidenceValueUnit = z.enum([
  "g",
  "mg",
  "µg",
  "kcal",
  "kJ",
  "g_protein",
  "g_fat",
  "g_carbohydrate",
  "g_fiber",
  "g_salt",
  "g_sugar",
  "g_saturated_fat",
  "kg_co2e",
  "l_water",
  "m2_land",
  // Miljø, ekstra LCA-indikatorer (per kg). Se ADR 0039: forsuring (g SO2-ekv) og eutrofiering
  // (g PO4-ekv) – tenner delskåren «eutrofiering og forsuring» i environment@1.0.0.
  "g_so2e",
  "g_po4e",
  // Knapphetsvektet vannbruk (L-ekv per kg), foretrukket over rått `l_water`. Se ADR 0040.
  "l_water_scarcity",
  // Ferskvanns-økotoksisitet (CTUe per kg), EF 3.1 / AGRIBALYSE. Tenner delskåren «pesticid- og
  // økotoksisk belastning» i environment@1.0.0. Se ADR 0042.
  "ctue_ecotox",
  // Avskogings-/biodiversitets-RISIKO som direkte delskårverdi i [0, 100] (basis `absolute`; høyere =
  // lavere risiko). Kildebelagt risikotier fra DeDuCE – IKKE et per-kg-mål. Se ADR 0044.
  "biodiversity_risk",
  // Dyrevelferd: Welfare Quality-delvurderinger i [0, 100] (basis `absolute`). Se ADR 0034.
  "wq_feeding",
  "wq_environment",
  "wq_health",
  "wq_behaviour",
  "wq_slaughter",
  "nok",
  // Tetthet for vekt↔volum-omregning (gram per milliliter, basis `absolute`). Tenner den
  // sporbare `ml`→`g`-massen; kilde må være godkjent for `density`-dimensjonen. Se ADR 0082/0083.
  "g_per_ml",
  "unknown",
]);
export type EvidenceValueUnit = z.infer<typeof EvidenceValueUnit>;

/**
 * Et enkeltstående bevis/datapunkt som knytter en påstand til en kilde med
 * confidence. EvidenceItem er byggesteinen all skåring til slutt skal kunne
 * spores tilbake til. Ikke-forhandlelig: ingen vurdering uten kilde.
 *
 * Tallbevis: når `value` er satt, skal både `valueUnit` (kontrollert vokabular)
 * og `valueBasis` følge med. Rent beskrivende bevis (uten `value`) trenger ingen
 * av delene.
 */
export const EvidenceItem = z
  .object({
    id: Id,
    /** Hva beviset gjelder for. Valgfritt for generelle/beskrivende bevis. */
    subjectType: SubjectType.optional(),
    subjectId: Id.optional(),
    /** Hva som faktisk hevdes/observeres. Nøytral, etterprøvbar formulering. */
    claim: z.string().min(1),
    /** Hvilken skåringsdimensjon beviset informerer (valgfritt – noen bevis er rent beskrivende). */
    dimension: ScoreDimension.optional(),
    /** Strukturert tallverdi der det er relevant (f.eks. utslipp eller næringsinnhold). */
    value: z.number().optional(),
    /** Enhet for `value` fra kontrollert vokabular. */
    valueUnit: EvidenceValueUnit.optional(),
    /** Fritekst-enhet kun for spesialtilfeller som ikke dekkes av `valueUnit`. */
    valueUnitText: z.string().min(1).optional(),
    /** Hva `value` er målt per (per_100g, per_kg, ...). Nødvendig for å kombinere bevis. */
    valueBasis: EvidenceValueBasis.optional(),
    source: SourceMetadata,
    confidence: Confidence,
    retrievedAt: IsoDateTime,
    notes: z.string().optional(),
    /** Hvilken pipeline-kjøring som produserte/oppdaterte beviset (valgfri kobling). */
    provenanceRunId: Id.optional(),
  })
  .refine((evidence) => evidence.value === undefined || evidence.valueUnit !== undefined, {
    message: "Bevis med en tallverdi (value) må ha valueUnit (kontrollert vokabular).",
    path: ["valueUnit"],
  })
  .refine((evidence) => evidence.value === undefined || evidence.valueBasis !== undefined, {
    message: "Bevis med en tallverdi (value) må ha valueBasis.",
    path: ["valueBasis"],
  });
export type EvidenceItem = z.infer<typeof EvidenceItem>;
