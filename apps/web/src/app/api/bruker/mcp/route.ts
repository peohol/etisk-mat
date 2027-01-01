import { NextResponse, type NextRequest } from "next/server";
import { parseBearer } from "@etisk-mat/agent-api";
import { UNAUTHORIZED, handleMcpMessage, rpcError } from "@etisk-mat/mcp";
import { NO_STORE, methodNotAllowed, readMcpMessage } from "@/lib/mcp-http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { authenticateUserAgent } from "@/lib/supabase/user-agent";
import { openAgentCalendar } from "@/lib/user-agent/calendar";
import { loadMenuData } from "@/lib/user-agent/data";
import { userOAuth } from "@/lib/user-agent/oauth";
import { createMenuServer } from "@/lib/user-agent/server";

/**
 * MCP for brukerens egen KI-agent (#835). Leser og regner, og endrer kalenderen når brukeren har gitt lov. Brukeren
 * kommer fra tokenet, og hvert kall er uten tilstand.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const reply = (body: unknown, status: number, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });

export async function POST(request: NextRequest): Promise<Response> {
  const client = createSupabaseAdminClient();
  if (!client) return reply({ error: "Etisk mat er ikke tilgjengelig akkurat nå." }, 503);

  let access;
  try {
    access = await authenticateUserAgent(client, parseBearer(request.headers.get("authorization")));
  } catch (cause) {
    console.error("Tilgangen til en KI-agent kunne ikke avgjøres.", cause);
    return reply({ error: "Etisk mat svarer ikke akkurat nå. Prøv igjen om litt." }, 503);
  }
  if (access.kind === "denied") {
    return reply(rpcError(null, UNAUTHORIZED, "Koble til Etisk mat på nytt."), 401, {
      // Viser KI-tjenesten hvor brukeren logger inn (RFC 9728).
      "www-authenticate": `Bearer realm="etisk-mat", resource_metadata="${userOAuth.resourceMetadataUrl()}", scope="${userOAuth.config.scope}"`,
    });
  }
  if (access.kind === "limited") {
    return reply({ error: "For mange kall på kort tid. Vent et minutt." }, 429, {
      "retry-after": "60",
    });
  }

  const read = await readMcpMessage(request);
  if ("response" in read) return read.response;
  const response = await handleMcpMessage(
    createMenuServer(
      () => loadMenuData(client, access.userId),
      () => openAgentCalendar(client, access),
    ),
    read.message,
  );
  return response === null
    ? new Response(null, { status: 202, headers: NO_STORE })
    : reply(response, 200);
}

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
