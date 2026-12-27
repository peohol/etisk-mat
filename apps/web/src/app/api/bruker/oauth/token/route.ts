import { tokenRoute } from "@/lib/oauth/token-route";
import { createUserGrantStore } from "@/lib/supabase/user-agent";
import { newUserAgentSecret, userOAuth } from "@/lib/user-agent/oauth";

export const dynamic = "force-dynamic";

/** Token-endepunktet for brukernes egne KI-agenter (#838). */
export const POST = tokenRoute(userOAuth, createUserGrantStore, newUserAgentSecret);
