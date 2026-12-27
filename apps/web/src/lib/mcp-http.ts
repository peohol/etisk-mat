import { NextResponse } from "next/server";
import { PARSE_ERROR, rpcError } from "@etisk-mat/mcp";

/** HTTP-delen av MCP, felles for agent-API-et og brukernes egne KI-agenter. */

const MAX_BODY_BYTES = 64 * 1024;
export const NO_STORE = { "cache-control": "no-store" };

/** Leser meldingen. Er den for stor eller ikke JSON, returneres svaret som skal sendes. */
export async function readMcpMessage(
  request: Request,
): Promise<{ message: unknown } | { response: Response }> {
  const body = await request.text();
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
    return {
      response: NextResponse.json({ error: "Forespørselen er for stor." }, { status: 413 }),
    };
  }
  try {
    return { message: JSON.parse(body) as unknown };
  } catch {
    return {
      response: NextResponse.json(rpcError(null, PARSE_ERROR, "Ugyldig JSON."), {
        status: 400,
        headers: NO_STORE,
      }),
    };
  }
}

/** Ingen server-initierte strømmer (GET/SSE) eller økter å avslutte (DELETE). */
export function methodNotAllowed(): Response {
  return new Response(null, { status: 405, headers: { allow: "POST" } });
}
