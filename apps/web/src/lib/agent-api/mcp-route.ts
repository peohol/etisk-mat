import { NextResponse } from "next/server";
import { handleMcpRequest, PARSE_ERROR } from "@etisk-mat/agent-api";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createWebAgentApiPorts } from "./ports";

/**
 * Felles håndtering for MCP-rutene (ADR 0177). Nøkkelen kommer enten fra `Authorization: Bearer` eller
 * fra stien (`/api/mcp/<nøkkel>`) for klienter som bare tar imot en adresse (egendefinert connector).
 * Uten tilstand: hvert POST er én JSON-RPC-melding, svaret er JSON.
 */

const MAX_BODY_BYTES = 64 * 1024;
const NO_STORE = { "cache-control": "no-store" };

export async function handleMcpPost(request: Request, agentKey: string | null): Promise<Response> {
  const client = createSupabaseAdminClient();
  if (!client) {
    return NextResponse.json({ error: "Agent-API-et er ikke konfigurert her." }, { status: 503 });
  }
  const body = await request.text();
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Forespørselen er for stor." }, { status: 413 });
  }
  let message: unknown;
  try {
    message = JSON.parse(body) as unknown;
  } catch {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: PARSE_ERROR, message: "Ugyldig JSON." } },
      { status: 400, headers: NO_STORE },
    );
  }
  const outcome = await handleMcpRequest(createWebAgentApiPorts(client), agentKey, message);
  if (outcome.status === 202) return new Response(null, { status: 202, headers: NO_STORE });
  const headers =
    outcome.status === 401
      ? { ...NO_STORE, "www-authenticate": 'Bearer realm="etisk-mat-agent"' }
      : NO_STORE;
  return NextResponse.json(outcome.body, { status: outcome.status, headers });
}

/** Ingen server-initierte strømmer (GET/SSE) eller økter å avslutte (DELETE). */
export function methodNotAllowed(): Response {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
