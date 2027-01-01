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
  // `g_sugar` er LEGACY: tolkes som totalt sukker (mono-/disakkarider). Beholdt bakoverkompatibelt
  // for eksisterende import/visning. Nye formler skal foretrekke `g_total_sugar` og skille tilsatt
  // sukker (`g_added_sugar`) fra totalt. Se ADR 0100.
  "g_sugar",
  // Strukturert sukker-skille (ADR 0100): `g_total_sugar` = mono-/disakkarider totalt; `g_added_sugar`
  // = tilsatt sukker (kun når kilden har et eget felt for det). Mangler tilsatt sukker, skal scoring
  // bruke totalt sukker som svakere proxy med caveat/lavere confidence – ikke anta 0.
  "g_total_sugar",
  "g_added_sugar",
  "g_saturated_fat",
  // Mikronæringsstoffer (ADR 0100): strukturerte enheter for en egen mikronæringsmodell i helseskåren.
  // Foreløpig støttet i domene + scoring; Matvaretabellen-test-snapshotet bærer dem ennå IKKE (kun
  // makroer), så importmappingen er dokumentert som gjenstående. Manuell/utvidet data kan bruke dem nå.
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
  // Vitamin A står i to enheter: RAE i helseskåren, og RE som i anbefalt inntak og det som vises (#846).
  "µg_vitamin_a_rae",
  "µg_vitamin_a_re",
  "µg_iodine",
  "µg_selenium",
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
  // Andelen av en sammensatt vares kalorier som kommer fra dyret (0–1, basis `absolute`), f.eks.
  // eggeplommen i majones. Regnes av koden fra kildetall; en agent kan ikke skrive den inn (#756).
  "animal_calorie_share",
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
    /**
     * Valgfritt «typisk spenn» rundt `value` (samme enhet/grunnlag): nedre og øvre ende av et bånd fra
     * sammenlignbare observasjoner. Brukes f.eks. for pris (kr/kg varierer mellom merker/varer, ADR 0080),
     * så visningen kan vise «typisk X–Y» ved siden av hovedtallet. Rent beskrivende – skåringen bruker
     * fortsatt `value` som hovedtall. Begge må følges av `value`, og `valueLow ≤ value ≤ valueHigh`.
     */
    valueLow: z.number().optional(),
    valueHigh: z.number().optional(),
    /** Antall observasjoner spennet (`valueLow`/`valueHigh`) bygger på. */
    valueSampleSize: z.number().int().nonnegative().optional(),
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
    /**
     * Satt når repo-eier har vurdert og godtatt at akkurat dette kritiske velferdsfunnet (delskår under kritisk
     * terskel) ikke stopper en rett. `notice` er merknaden leseren ser i stedet for det etiske vetoet, og
     * `decision` er vedtaket (ADR). Uten feltet gir et kritisk funn veto som før (ADR 0035).
     */
    acceptedCriticalFinding: z
      .object({ notice: z.string().min(1), decision: z.string().min(1) })
      .optional(),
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
  })
  .refine(
    (evidence) =>
      (evidence.valueLow === undefined && evidence.valueHigh === undefined) ||
      evidence.value !== undefined,
    {
      message: "Et «typisk spenn» (valueLow/valueHigh) krever en hovedverdi (value).",
      path: ["value"],
    },
  )
  .refine(
    (evidence) =>
      evidence.valueLow === undefined ||
      evidence.valueHigh === undefined ||
      evidence.valueLow <= evidence.valueHigh,
    { message: "valueLow kan ikke være større enn valueHigh.", path: ["valueLow"] },
  )
  .refine(
    (evidence) =>
      evidence.value === undefined ||
      ((evidence.valueLow === undefined || evidence.valueLow <= evidence.value) &&
        (evidence.valueHigh === undefined || evidence.value <= evidence.valueHigh)),
    { message: "value må ligge innenfor spennet [valueLow, valueHigh].", path: ["value"] },
  );
export type EvidenceItem = z.infer<typeof EvidenceItem>;
