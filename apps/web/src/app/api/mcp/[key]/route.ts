import type { NextRequest } from "next/server";
import { parseBearer } from "@etisk-mat/agent-api";
import { handleMcpPost } from "@/lib/agent-api/mcp-route";
import { methodNotAllowed } from "@/lib/mcp-http";

/**
 * MCP med nøkkelen i adressen (`/api/mcp/<agentnøkkel>`, ADR 0177), for egendefinerte connectorer som
 * bare tar imot en URL. Nøkkelen valideres som en Bearer-nøkkel; ugyldig format gir «ingen nøkkel».
 */
export const dynamic = "force-dynamic";
/** Overføringen av nye ingredienser kan ta tid (`new-ingredient-sync.ts`). */
export const maxDuration = 60;

export async function POST(request: NextRequest, context: { params: Promise<{ key: string }> }) {
  const { key } = await context.params;
  return handleMcpPost(request, parseBearer(`Bearer ${key}`), "path");
}

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
