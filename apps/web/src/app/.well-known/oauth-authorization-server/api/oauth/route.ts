import { authorizationServerMetadata } from "@/lib/agent-api/oauth";

/** Metadata for innloggingen (RFC 8414: stien til utstederen kommer etter `.well-known`). */
export const dynamic = "force-dynamic";

export const GET = () => Response.json(authorizationServerMetadata());
