import { NextResponse } from "next/server";
import { handleMcpRequest, PARSE_ERROR, type McpHttpOutcome } from "@etisk-mat/agent-api";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { resourceMetadataUrl } from "./oauth";
import { createWebAgentApiPorts } from "./ports";

/**
 * Felles håndtering for MCP-rutene (ADR 0177). Nøkkelen kommer enten fra `Authorization: Bearer` (en
 * agentnøkkel, eller tilgangstokenet ChatGPT får ved innlogging, #812) eller
 * fra stien (`/api/mcp/<nøkkel>`) for klienter som bare tar imot en adresse (egendefinert connector).
 * Uten tilstand: hvert POST er én JSON-RPC-melding, svaret er JSON.
 */

const MAX_BODY_BYTES = 64 * 1024;
const NO_STORE = { "cache-control": "no-store" };

/**
 * Hvor nøkkelen kom fra. Med nøkkel i headeren svarer vi 401 + `WWW-Authenticate` som spesifikasjonen
 * sier. Med nøkkel i adressen (Claude-connector uten innlogging) svarer vi 403 i stedet: et 401 får
 * claude.ai til å tro at connectoren krever OAuth-innlogging og markere den som «koble til på nytt»,
 * selv om det eneste som er galt er nøkkelen i adressen.
 */
export type McpKeySource = "header" | "path";

export async function handleMcpPost(
  request: Request,
  agentKey: string | null,
  keySource: McpKeySource,
): Promise<Response> {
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
  return mcpHttpResponse(outcome, keySource);
}

/** Gjør utfallet om til et HTTP-svar. Avvist nøkkel: 401 + WWW-Authenticate fra header, 403 fra adressen. */
export function mcpHttpResponse(outcome: McpHttpOutcome, keySource: McpKeySource): Response {
  if (outcome.status === 202) return new Response(null, { status: 202, headers: NO_STORE });
  if (outcome.status === 401) {
    return keySource === "header"
      ? NextResponse.json(outcome.body, {
          status: 401,
          headers: {
            ...NO_STORE,
            // Viser ChatGPT hvor den logger inn (RFC 9728).
            "www-authenticate": `Bearer realm="etisk-mat-agent", resource_metadata="${resourceMetadataUrl()}"`,
          },
        })
      : NextResponse.json(outcome.body, { status: 403, headers: NO_STORE });
  }
  return NextResponse.json(outcome.body, { status: outcome.status, headers: NO_STORE });
}

/** Ingen server-initierte strømmer (GET/SSE) eller økter å avslutte (DELETE). */
export function methodNotAllowed(): Response {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
