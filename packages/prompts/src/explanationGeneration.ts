import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

export interface ExplanationGenerationContext {
  /** Hva som forklares: en ingrediens eller en oppskrift. */
  subjectType: "ingredient" | "recipe";
  /** Kort beskrivelse av subjektet (navn/tittel og nøkkeldata). */
  subjectDescription: string;
  /** Grunnlaget som skal forklares: delskårer, vekter, kilder, confidence. */
  assessmentSummary: string;
}

/**
 * Placeholder-prompt for forklarings-agenten. Gjør INGEN API-kall – returnerer kun prompt-teksten.
 *
 * Agenten skriver to forklaringer av et ALLEREDE FORELIGGENDE vurderingsgrunnlag: en kort i klart
 * språk og en teknisk. Den skal IKKE gjøre nye vurderinger, hente nye kilder eller endre tall –
 * kun formidle grunnlaget ærlig, inkludert usikkerhet. Output skal validere mot
 * Explanation-skjemaet i @etisk-mat/domain.
 */
export function explanationGenerationPrompt(ctx: ExplanationGenerationContext): string {
  const subjectLabel = ctx.subjectType === "recipe" ? "oppskrift" : "ingrediens";
  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.explanationGeneration})`,
    `Skriv to forklaringer av vurderingsgrunnlaget for denne ${subjectLabel}en.`,
    "Produser JSON som validerer mot Explanation-skjemaet i @etisk-mat/domain.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "- Gjør INGEN nye vurderinger: ikke hent nye kilder, ikke endre tall, ikke legg til påstander.",
    "- `shortText`: kort, klart språk for vanlige brukere. Ingen fagsjargong.",
    "- `technicalText`: kildebruk, delskårer/vekter og usikkerhet, presist og etterprøvbart.",
    "- Vær ærlig om usikkerhet og datahull; legg forbehold i `caveats`.",
    "- Ikke få tall til å se mer presise ut enn grunnlaget tillater.",
    "",
    `## Subjekt (${subjectLabel})\n${ctx.subjectDescription}`,
    "",
    `## Vurderingsgrunnlag\n${ctx.assessmentSummary}`,
  ].join("\n");
}
