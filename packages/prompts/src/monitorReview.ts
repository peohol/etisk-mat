import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

export interface MonitorReviewContext {
  /** Hva som revideres: en ingrediens eller en oppskrift. */
  subjectType: "ingredient" | "recipe";
  /** Kort beskrivelse av subjektet (navn/tittel og nøkkeldata). */
  subjectDescription: string;
  /** Gjeldende evidenspakke/vurdering (kilder, skårer, confidence, sist vurdert). */
  currentAssessmentSummary: string;
  /** Nyere kunnskap/kandidatfunn fra GODKJENTE kilder som skal vurderes mot gjeldende vurdering. */
  newKnowledgeSummary: string;
}

/**
 * Placeholder-prompt for monitor-agenten. Gjør INGEN API-kall og henter INGEN kilder selv –
 * returnerer kun prompt-teksten.
 *
 * Monitoren sammenligner gjeldende vurdering med nyere kunnskap (innhentet separat fra godkjente
 * kilder) og anbefaler om vurderingen bør revideres. Den oppdaterer ALDRI skårer direkte – kun en
 * review-kandidat med diff. Output skal validere mot MonitorReview-skjemaet i @etisk-mat/domain.
 */
export function monitorReviewPrompt(ctx: MonitorReviewContext): string {
  const subjectLabel = ctx.subjectType === "recipe" ? "oppskrift" : "ingrediens";
  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.monitorReview})`,
    `Revider gjeldende vurdering av denne ${subjectLabel}en mot nyere kunnskap.`,
    "Produser JSON som validerer mot MonitorReview-skjemaet i @etisk-mat/domain.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "- Du skal IKKE hente nye kilder selv. Vurder kun det oppgitte grunnlaget.",
    "- Du skal ALDRI oppdatere skårer direkte. Anbefal kun review med begrunnelse og diff.",
    "- Sett likelyScoreImpact ('none'/'low'/'medium'/'high') edruelig – ikke overdriv funn.",
    "- Hvis ingenting vesentlig er endret: shouldReview=false og likelyScoreImpact='none'.",
    "- Anbefal review ved nye nasjonale råd, store faglige oversikter eller myndighetsendringer.",
    "",
    `## Subjekt (${subjectLabel})\n${ctx.subjectDescription}`,
    "",
    `## Gjeldende vurdering\n${ctx.currentAssessmentSummary}`,
    "",
    `## Nyere kunnskap (fra godkjente kilder)\n${ctx.newKnowledgeSummary}`,
  ].join("\n");
}
