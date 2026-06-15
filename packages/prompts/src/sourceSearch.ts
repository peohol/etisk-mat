import { PROMPT_VERSIONS, SHARED_AGENT_RULES } from "./versions";

export interface SourceSearchContext {
  /** Hva det søkes etter (f.eks. "norske næringsdata for gulrot"). */
  query: string;
  /** Godkjente domener agenten har lov til å foreslå kandidater fra. */
  allowedDomains: string[];
}

/**
 * Placeholder-prompt for kildesøk-agenten. Gjør INGEN API-kall og utfører INGEN crawling –
 * returnerer kun prompt-teksten.
 *
 * Agenten foreslår KUN kandidatkilder innenfor de godkjente domenene; den får ikke bestemme selv hvilke
 * domener som er akseptable. En deterministisk allowlist-sjekk avgjør hva som faktisk slipper gjennom.
 * Output skal validere mot SourceSearchResult-skjemaet i @etisk-mat/domain.
 */
export function sourceSearchPrompt(ctx: SourceSearchContext): string {
  const domains =
    ctx.allowedDomains.length > 0
      ? ctx.allowedDomains.map((d) => `- ${d}`).join("\n")
      : "- (ingen godkjente domener oppgitt – ikke foreslå noen kandidater)";

  return [
    `# Oppgave (versjon ${PROMPT_VERSIONS.sourceSearch})`,
    "Finn kandidatkilder for søket under, KUN innenfor de godkjente domenene.",
    "Produser JSON som validerer mot SourceSearchResult-skjemaet i @etisk-mat/domain.",
    "",
    "## Regler",
    ...SHARED_AGENT_RULES.map((rule) => `- ${rule}`),
    "- Foreslå KUN kandidater fra de godkjente domenene under. Ikke utvid listen selv.",
    "- Ikke crawl eller hent innhold. Foreslå kun kandidat-URL-er med klassifisering og begrunnelse.",
    "- Sett dimensjon (recipe/nutrition/price/environment/animal_welfare/scoring_methodology/density) per kandidat.",
    "- Hvis ingen godkjent kilde passer: returner en tom kandidatliste.",
    "",
    `## Søk\n${ctx.query}`,
    "",
    `## Godkjente domener\n${domains}`,
  ].join("\n");
}
