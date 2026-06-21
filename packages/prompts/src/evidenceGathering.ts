import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

/**
 * Dimensjonene som har egne fagagenter (ADR 0052 steg 9). NB: dette er SKÅRINGS-dimensjoner
 * (`ScoreDimension`, der dyrevelferd heter "welfare") – kilderegisterets `SourceDimension`
 * bruker "animal_welfare", og den mappingen eier kalleren når kildene velges ut.
 */
export type EvidenceGatheringDimension = "health" | "environment" | "welfare";

export interface EvidenceSourceExcerpt {
  /** Godkjent kilde (SourceRecord-id) utdraget kommer fra. */
  sourceRecordId: string;
  /** Kildens tittel/navn (for lesbarhet i prompten). */
  title: string;
  /** Utdrag fra kilde-snapshotet agenten skal lese. Agenten henter ALDRI innhold selv. */
  excerpt: string;
}

export interface EvidenceGatheringContext {
  /** Dimensjonen fagagenten eier. */
  dimension: EvidenceGatheringDimension;
  /** Ingrediensen det søkes belegg for. */
  subjectId: string;
  subjectName: string;
  /** Godkjente kilder MED innhold (utdrag fra snapshots), dimensjonsavgrenset av kalleren. */
  sources: EvidenceSourceExcerpt[];
}

/**
 * Fag-veiledning per dimensjon. Enhetslistene speiler `EvidenceValueUnit` i @etisk-mat/domain
 * (ADR 0010/0034/0039–0044) – holdes i sync manuelt; avvik fanges av skjemavalideringen.
 */
const DIMENSION_GUIDANCE: Record<EvidenceGatheringDimension, string[]> = {
  health: [
    "Du er FAGAGENT FOR ERNÆRING. Hent næringsverdier per 100 g spiselig vare.",
    "Tillatte enheter: kcal, kJ, g_protein, g_fat, g_carbohydrate, g_fiber, g_salt, g_total_sugar",
    "(totalt sukker; g_sugar er legacy-alias), g_added_sugar (KUN hvis kilden har eget felt for",
    "tilsatt sukker – aldri lik totalt), g_saturated_fat, og mikronæring (mg_iron, mg_zinc,",
    "mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c,",
    "mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium) når tilgjengelig – alle med",
    'valueBasis "per_100g". Sett dimension til "health".',
  ],
  environment: [
    "Du er FAGAGENT FOR MILJØ. Hent LCA-indikatorer per kg vare.",
    "Tillatte enheter: kg_co2e, m2_land, l_water_scarcity (foretrekkes over l_water), l_water,",
    'g_so2e, g_po4e, ctue_ecotox – alle med valueBasis "per_kg". Unntak: biodiversity_risk er en',
    'direkte delskår i [0, 100] med valueBasis "absolute". Sett dimension til "environment".',
    "Oppgi scenario/forbehold (f.eks. produksjonsland) i notes når kilden skiller.",
  ],
  welfare: [
    "Du er FAGAGENT FOR DYREVELFERD. Hent velferdsobservasjoner for arten/produksjonssystemet.",
    "Strukturerte verdier: wq_feeding, wq_environment, wq_health, wq_behaviour, wq_slaughter i",
    '[0, 100] med valueBasis "absolute" – KUN når kilden gir grunnlag for nivået; ellers',
    "beskrivende claims uten value (rådata som dødelighet beskrives i claim/notes).",
    'Sett dimension til "welfare". For planteingredienser: ingen claims (tom liste).',
  ],
};

/**
 * Fagagent-prompt (ADR 0052 steg 9): leser KUN de vedlagte kildeutdragene og produserer
 * kildebundne påstander for ÉN dimensjon og ÉN ingrediens. Bygger kun tekst – ingen API-kall.
 */
export function evidenceGatheringPrompt(ctx: EvidenceGatheringContext): string {
  const sources = ctx.sources.length
    ? ctx.sources.flatMap((source) => [
        `### ${source.title} (sourceRecordId: ${source.sourceRecordId})`,
        source.excerpt,
        "",
      ])
    : ["(ingen kildeutdrag oppgitt – returner tom claims-liste)"];

  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.evidenceGathering})`,
    "Du leser vedlagte utdrag fra GODKJENTE kilder og produserer kildebundne påstander som JSON",
    "som validerer mot GatheredEvidence-skjemaet i @etisk-mat/domain.",
    "",
    "## Fagrolle",
    ...DIMENSION_GUIDANCE[ctx.dimension],
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "- Bruk KUN innholdet i kildeutdragene under. Ingen egen kunnskap, ingen andre kilder,",
    "  ingen henting.",
    "- Hver påstand MÅ ha sourceRecordId fra utdraget den er lest ut av – aldri en annen.",
    "- Påstander med tallverdi må ha valueUnit (vokabularet over) og valueBasis.",
    "- Gir utdragene ikke belegg for noe, returner tom claims-liste og forklar i coverageSummary.",
    "- Sett confidence per påstand etter hvor entydig kilden er (0–1).",
    "",
    "## Utdata",
    "Returner KUN ett JSON-objekt med feltene:",
    `  "dimension" (nøyaktig "${ctx.dimension}"),`,
    `  "subjectType" ("ingredient"), "subjectId" (nøyaktig "${ctx.subjectId}"),`,
    '  "claims" (liste av { claim, value?, valueUnit?, valueUnitText?, valueBasis?,',
    "    sourceRecordId, confidence, notes? }),",
    '  "coverageSummary" (kort norsk oppsummering av hva kildene ga/ikke ga belegg for).',
    "",
    `## Ingrediens\n${ctx.subjectName} (subjectId: ${ctx.subjectId})`,
    "",
    "## Kildeutdrag",
    ...sources,
  ].join("\n");
}
