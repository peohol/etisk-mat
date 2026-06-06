import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

export interface EvidenceGatheringContext {
  /** Hva det søkes belegg for (f.eks. en ingrediens og en dimensjon). */
  subject: string;
  /** Liste over godkjente kilder agenten har lov til å bruke. */
  allowedSources: string[];
}

/**
 * Placeholder-prompt for innhenting av kildebelagt evidens.
 * Gjør INGEN API-kall og utfører INGEN crawling – returnerer kun prompt-teksten.
 */
export function evidenceGatheringPrompt(ctx: EvidenceGatheringContext): string {
  const sources =
    ctx.allowedSources.length > 0
      ? ctx.allowedSources.map((s) => `- ${s}`).join("\n")
      : "- (ingen kilder oppgitt – ikke produser påstander)";

  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.evidenceGathering})`,
    "Samle inn EvidenceItem-er som underbygger en vurdering.",
    "Produser JSON som validerer mot EvidenceItem-skjemaet i @etisk-mat/domain.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "- Hver påstand MÅ knyttes til en av de godkjente kildene under.",
    "- Bruk KUN de godkjente kildene. Ingen andre kilder, ingen crawling.",
    "",
    `## Hva det søkes belegg for\n${ctx.subject}`,
    "",
    `## Godkjente kilder\n${sources}`,
  ].join("\n");
}
