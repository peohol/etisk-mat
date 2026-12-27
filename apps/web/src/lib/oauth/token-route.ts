import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { OAuthGrantStore, OAuthServer } from "./server";

const MAX_BODY_BYTES = 20 * 1024;
const HEADERS = { "cache-control": "no-store" };

/** Token-endepunktet for én av innloggingene. */
export function tokenRoute(
  server: OAuthServer,
  createStore: (client: SupabaseClient) => OAuthGrantStore,
  newSecret: () => string,
) {
  return async function POST(request: Request): Promise<Response> {
    const client = createSupabaseAdminClient();
    if (!client) return NextResponse.json({ error: "server_error" }, { status: 503 });
    const body = await request.text();
    if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "invalid_request" }, { status: 413, headers: HEADERS });
    }
    const reply = await server.handleTokenRequest(
      new URLSearchParams(body),
      createStore(client),
      newSecret,
    );
    return NextResponse.json(reply.body, { status: reply.status, headers: HEADERS });
  };
}
