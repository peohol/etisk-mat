import { NextResponse, type NextRequest } from "next/server";
import {
  createSupabaseAgentApiPorts,
  describeActions,
  dispatch,
  httpStatusFor,
  parseBearer,
} from "@etisk-mat/agent-api";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Agent-API-et over HTTP (ADR 0177). Brukes av CLI-en `pnpm kall` fra Claude Code-tråder.
 *
 * `POST { action, input }` med `Authorization: Bearer <agentnøkkel>`. Rollen følger nøkkelen; all
 * validering, rollekontroll og logging skjer i `@etisk-mat/agent-api` og i databasefunksjonene.
 * `GET` gir den offentlige handlingskatalogen (navn, beskrivelse, skjema) uten data.
 */

export const dynamic = "force-dynamic";

/** Øvre grense for forespørselens størrelse; handlingene tar bare små JSON-objekter. */
const MAX_BODY_BYTES = 64 * 1024;

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
}

export async function GET() {
  return json({ ok: true, data: describeActions() }, 200);
}

export async function POST(request: NextRequest) {
  const client = createSupabaseAdminClient();
  if (!client) {
    return json(
      { ok: false, code: "unavailable", message: "Agent-API-et er ikke konfigurert her." },
      503,
    );
  }
  const body = await request.text();
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
    return json({ ok: false, code: "invalid_request", message: "Forespørselen er for stor." }, 413);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(body) as unknown;
  } catch {
    return json(
      { ok: false, code: "invalid_request", message: "Forespørselen må være JSON." },
      400,
    );
  }
  const result = await dispatch(
    createSupabaseAgentApiPorts(client),
    parseBearer(request.headers.get("authorization")),
    parsed,
  );
  return json(result, httpStatusFor(result));
}
