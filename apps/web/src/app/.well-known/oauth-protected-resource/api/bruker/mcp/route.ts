import { userOAuth } from "@/lib/user-agent/oauth";

/** Forteller KI-tjenesten hvor brukeren logger inn for `/api/bruker/mcp` (RFC 9728). */
export const dynamic = "force-dynamic";

export const GET = () => Response.json(userOAuth.protectedResourceMetadata());
