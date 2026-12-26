/**
 * Hendelse-trigget agent-kjøring (ADR 0155, produksjonsklargjøring Fase 4, B2 «god nok»-varianten):
 * når admin legger inn en ny oppskrift, VARSLES utføreren (ADR 0192) gjennom API-triggeren («kjør nå») slik at
 * pipeline-kjøringen starter uten at noen gjør det manuelt. Selve kjøringen er uendret – utføreren
 * gjør `intake-submissions` + status-løypa akkurat som før (docs/runbooks/routine-oppskriftsimport.md).
 *
 * BEST-EFFORT og aldri blokkerende: innsendingen er allerede trygt lagret i `recipe_submissions`
 * FØR varselet sendes, og agentkøen (`follow_up_import`) bestiller på nytt – et tapt varsel betyr bare at
 * kjøringen starter ved neste planlagte kjøring i stedet. Derfor: manglende konfigurasjon er en
 * stille no-op, nettverksfeil svelges (kort timeout), og ingen feil når admin-flaten.
 *
 * Konfigurasjon (settes i kjøremiljøet, f.eks. Vercel):
 *  - `ROUTINE_TRIGGER_URL`   – API-trigger-URL-en (`/fire`-endepunktet) fra den planlagte oppgaven
 *                             (claude.ai/code/routines → API trigger).
 *  - `ROUTINE_TRIGGER_TOKEN` – bearer-token (`sk-ant-oat01-…`) som genereres for triggeren.
 *  - `ROUTINE_TRIGGER_BETA`  – valgfri overstyring av `anthropic-beta`-headeren (default under). Endepunktet
 *                             er eksperimentelt og krever denne headeren; verdien kan endres av Anthropic,
 *                             så den kan settes i miljøet uten kodeendring hvis den bumpes.
 *
 * Endepunktets kontrakt (Claude Code Routines `/fire`, forskningsforhåndsvisning): POST med
 * `Authorization: Bearer <token>` + `anthropic-beta` + `anthropic-version`, og en valgfri `text`-streng
 * i body som gis til utføreren sammen med den lagrede prompten. Manglende beta-header ⇒ HTTP 400.
 */

/** Default `anthropic-beta`-header for det eksperimentelle Routine-`/fire`-endepunktet (docs, 2026-04). */
const DEFAULT_ROUTINE_BETA = "experimental-cc-routine-2026-04-01";
/** Anthropic API-versjon som `/fire`-endepunktet forventer. */
const ANTHROPIC_VERSION = "2023-06-01";

export interface TriggerPipelineOptions {
  /** Injiserbar fetch (test). Default: global fetch. */
  fetchImpl?: typeof fetch;
  /** Injiserbart miljø (test). Default: process.env. */
  env?: Record<string, string | undefined>;
}

export interface TriggerPipelineResult {
  /** 'sent' = varsel sendt (2xx), 'skipped' = ikke konfigurert, 'failed' = forsøkt men feilet. */
  outcome: "sent" | "skipped" | "failed";
}

/** Varsler utføreren om at pipeline-innboksen har fått nytt innhold. Kaster ALDRI. */
export async function triggerPipelineRun(
  reason: string,
  options: TriggerPipelineOptions = {},
): Promise<TriggerPipelineResult> {
  const env = options.env ?? process.env;
  const url = env.ROUTINE_TRIGGER_URL?.trim();
  if (!url) {
    // Diagnostikk-hjelp under oppsett (Vercel-funksjonsloggen): gjør «skjer ingenting» synlig, uten
    // å blokkere admin. Steady-state med URL satt logger «sent», så dette er lav-volum.
    console.info(
      `[pipeline-trigger] hoppet over «${reason}»: ROUTINE_TRIGGER_URL er ikke satt (best-effort). ` +
        "Sett den i Vercel og REDEPLOY for å utløse utføreren automatisk.",
    );
    return { outcome: "skipped" };
  }
  const token = env.ROUTINE_TRIGGER_TOKEN?.trim();
  const beta = env.ROUTINE_TRIGGER_BETA?.trim() || DEFAULT_ROUTINE_BETA;
  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        // Påkrevd av det eksperimentelle Routine-`/fire`-endepunktet – uten disse svarer det HTTP 400.
        "anthropic-beta": beta,
        "anthropic-version": ANTHROPIC_VERSION,
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      // `/fire` tar en valgfri `text`-streng (frifelt) som gis til utføreren ved siden av prompten.
      body: JSON.stringify({ text: reason }),
      signal: AbortSignal.timeout(5_000),
    });
    if (response.ok) {
      console.info(`[pipeline-trigger] utløste utføreren for «${reason}» (HTTP ${response.status}).`);
      return { outcome: "sent" };
    }
    console.warn(
      `[pipeline-trigger] trigger-URL svarte HTTP ${response.status} for «${reason}» ` +
        "(best-effort; tidsplanen tar den). Sjekk URL/token i Vercel.",
    );
    return { outcome: "failed" };
  } catch (error) {
    console.warn(
      `[pipeline-trigger] nådde ikke trigger-URL for «${reason}»: ` +
        `${error instanceof Error ? error.message : String(error)} (best-effort; tidsplanen tar den).`,
    );
    return { outcome: "failed" };
  }
}
