/**
 * Hendelse-trigget agent-kjøring (ADR 0155, produksjonsklargjøring Fase 4, B2 «god nok»-varianten):
 * når admin legger inn en ny oppskrift, VARSLES Routinens API-trigger («kjør nå») slik at
 * pipeline-kjøringen starter uten at noen gjør det manuelt. Selve kjøringen er uendret – Routinen
 * gjør `intake-submissions` + status-løypa akkurat som før (docs/runbooks/routine-oppskriftsimport.md).
 *
 * BEST-EFFORT og aldri blokkerende: innsendingen er allerede trygt lagret i `recipe_submissions`
 * FØR varselet sendes, og Routinens tidsplan-trigger er fallback – et tapt varsel betyr bare at
 * kjøringen starter ved neste planlagte kjøring i stedet. Derfor: manglende konfigurasjon er en
 * stille no-op, nettverksfeil svelges (kort timeout), og ingen feil når admin-flaten.
 *
 * Konfigurasjon (settes i kjøremiljøet, f.eks. Vercel):
 *  - `ROUTINE_TRIGGER_URL`   – API-trigger-URL-en fra Routinen (claude.ai/code/routines → API trigger).
 *  - `ROUTINE_TRIGGER_TOKEN` – valgfri bearer-token hvis triggeren krever det.
 */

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

/** Varsler Routinens API-trigger om at pipeline-innboksen har fått nytt innhold. Kaster ALDRI. */
export async function triggerPipelineRun(
  reason: string,
  options: TriggerPipelineOptions = {},
): Promise<TriggerPipelineResult> {
  const env = options.env ?? process.env;
  const url = env.ROUTINE_TRIGGER_URL?.trim();
  if (!url) return { outcome: "skipped" };
  const token = env.ROUTINE_TRIGGER_TOKEN?.trim();
  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      // Kort begrunnelse for kjøringen (ignoreres trygt hvis triggeren ikke leser body).
      body: JSON.stringify({ reason }),
      signal: AbortSignal.timeout(5_000),
    });
    return { outcome: response.ok ? "sent" : "failed" };
  } catch {
    return { outcome: "failed" };
  }
}
