import { generateAgentKey } from "@etisk-mat/agent-api";
import { imageOAuth } from "@/lib/agent-api/oauth";
import { tokenRoute } from "@/lib/oauth/token-route";
import { createOAuthGrantStore } from "@/lib/supabase/agent-oauth";

export const dynamic = "force-dynamic";

/** Token-endepunktet for bildene fra ChatGPT (#812). */
export const POST = tokenRoute(imageOAuth, createOAuthGrantStore, generateAgentKey);
