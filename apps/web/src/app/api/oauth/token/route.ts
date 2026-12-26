import { NextResponse } from "next/server";
import { generateAgentKey } from "@etisk-mat/agent-api";
import { handleTokenRequest } from "@/lib/agent-api/oauth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createOAuthGrantStore } from "@/lib/supabase/agent-oauth";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 20 * 1024;
const HEADERS = { "cache-control": "no-store" };

/** Token-endepunktet for ChatGPT (#812). */
export async function POST(request: Request): Promise<Response> {
  const client = createSupabaseAdminClient();
  if (!client) return NextResponse.json({ error: "server_error" }, { status: 503 });
  const body = await request.text();
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "invalid_request" }, { status: 413, headers: HEADERS });
  }
  const reply = await handleTokenRequest(
    new URLSearchParams(body),
    createOAuthGrantStore(client),
    generateAgentKey,
  );
  return NextResponse.json(reply.body, { status: reply.status, headers: HEADERS });
}
