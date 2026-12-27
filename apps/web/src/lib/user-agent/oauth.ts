import { CHATGPT, CLAUDE, createOAuthServer, generateSecret } from "@/lib/oauth/server";

/**
 * Innlogging for brukerens egen KI-agent (#838, ADR 20261227-hk4j). Brukeren logger inn på Etisk mat og godkjenner
 * selv, og tilkoblingen gjelder bare hens egne data. Adskilt fra agent-API-et: egen adresse, egen utsteder og egne
 * tabeller, så et token herfra er ukjent der, og omvendt.
 *
 * En ny KI-tjeneste legges til i `clients`, uten andre endringer.
 */
export const userOAuth = createOAuthServer({
  resourcePath: "/api/bruker/mcp",
  issuerPath: "/api/bruker/oauth",
  consentPath: "/konto/koble-til",
  scope: "meny.les",
  resourceName: "Etisk mat – måltidsplanlegging",
  clients: [CHATGPT, CLAUDE],
});

export const newUserAgentSecret = () => generateSecret("emu_");
