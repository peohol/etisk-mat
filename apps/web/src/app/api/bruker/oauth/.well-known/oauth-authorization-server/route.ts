import { userOAuth } from "@/lib/user-agent/oauth";

/** Samme metadata for klienter som legger `.well-known` etter utstederens sti. */
export const dynamic = "force-dynamic";

export const GET = () => Response.json(userOAuth.authorizationServerMetadata());
