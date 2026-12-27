import type { NextRequest } from "next/server";
import { parseBearer } from "@etisk-mat/agent-api";
import { handleMcpPost } from "@/lib/agent-api/mcp-route";
import { methodNotAllowed } from "@/lib/mcp-http";

/** MCP med `Authorization: Bearer <agentnøkkel>` (ADR 0177). */
export const dynamic = "force-dynamic";
/** Overføringen av nye ingredienser kan ta tid (`new-ingredient-sync.ts`). */
export const maxDuration = 60;

export function POST(request: NextRequest) {
  return handleMcpPost(request, parseBearer(request.headers.get("authorization")), "header");
}

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
