# Brukerens egen KI-agent (pilot)

Beslutning: [ADR 20261227-hk4j](../adr/20261227-hk4j-brukerens-egen-ki-agent-far-egen-lesende-tilgang.md).
Adressen brukeren legger inn i KI-tjenesten: `https://www.etiskmat.no/api/bruker/mcp`, med OAuth.

## Slå av og på

Kjør i SQL Editor for Supabase-prosjektet. Det virker fra neste kall. Tilkoblingene beholdes og virker igjen når
den slås på.

```sql
update user_agent_access set enabled = false, updated_at = now(); -- av
update user_agent_access set enabled = true, updated_at = now();  -- på
```

## Koble fra én bruker

Brukeren gjør det selv på kontosiden, under «KI-assistenter». Ved mistanke om misbruk:

```sql
update user_agent_connections set revoked_at = now() where user_id = '<bruker-id>' and revoked_at is null;
```

## Feilsøking

- **KI-tjenesten ber om ny innlogging:** tilkoblingen er trukket tilbake, eller den har ikke vært brukt på 90 dager. Slå opp `revoked_at` og `last_used_at` i `user_agent_connections`.
- **«Denne siden åpnes fra KI-tjenesten …» på samtykkesiden:** klient-id-en eller tilbakeadressen er ukjent. Har
  tjenesten endret dem, rettes de i `apps/web/src/lib/oauth/server.ts`.
- **Svaret er 429:** over 60 kall på ett minutt fra samme tilkobling.
- **Svaret er 503:** piloten er slått av, eller databasen eller kontooppslaget svarte ikke. Loggen i Vercel sier hva, uten brukerens data.
- **Et nytt verktøy vises ikke:** KI-tjenestene lagrer verktøylista. Oppdater tilkoblingen der.
