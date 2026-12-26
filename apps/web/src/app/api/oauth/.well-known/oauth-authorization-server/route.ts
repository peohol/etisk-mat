import { authorizationServerMetadata } from "@/lib/agent-api/oauth";

/** Samme metadata for klienter som legger `.well-known` etter utstederens sti. */
export const dynamic = "force-dynamic";

export const GET = () => Response.json(authorizationServerMetadata());
