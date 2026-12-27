import { userOAuth } from "@/lib/user-agent/oauth";

/** Metadata for innloggingen til brukernes egne KI-agenter (RFC 8414). */
export const dynamic = "force-dynamic";

export const GET = () => Response.json(userOAuth.authorizationServerMetadata());
