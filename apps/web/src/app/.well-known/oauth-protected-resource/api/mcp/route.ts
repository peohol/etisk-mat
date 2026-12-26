import { protectedResourceMetadata } from "@/lib/agent-api/oauth";

/** Forteller MCP-klienter hvor de logger inn for `/api/mcp` (RFC 9728). */
export const dynamic = "force-dynamic";

export const GET = () => Response.json(protectedResourceMetadata());
