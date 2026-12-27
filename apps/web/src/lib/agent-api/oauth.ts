import { CHATGPT, createOAuthServer } from "@/lib/oauth/server";

/**
 * Innlogging for bildene fra ChatGPT (#812). Samtykket gis av en innlogget administrator, og en tilkobling blir en
 * vanlig rad i `agent_keys` med rollen `bilder`.
 *
 * Connectorene med nøkkel i adressen (`/api/mcp/<nøkkel>`) finner ingen metadata og blir ikke bedt om å logge inn.
 */
export const imageOAuth = createOAuthServer({
  resourcePath: "/api/mcp",
  issuerPath: "/api/oauth",
  consentPath: "/admin/koble-til",
  scope: "bilder",
  resourceName: "Etisk mat",
  clients: [CHATGPT],
});

export const CONNECTION_LABEL = "ChatGPT – bilder";
