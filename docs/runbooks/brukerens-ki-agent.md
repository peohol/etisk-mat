# Brukerens egen KI-agent

Beslutninger: [ADR 20261227-hk4j](../adr/20261227-hk4j-brukerens-egen-ki-agent-far-egen-lesende-tilgang.md) (lesing) og
[ADR 20270101-djdk](../adr/20270101-djdk-brukerens-ki-agent-kan-endre-kalenderen-nar-brukeren-har-git.md) (kalenderen).
Adressen brukeren legger inn i KI-tjenesten: `https://www.etiskmat.no/api/bruker/mcp`, med OAuth.

## Slå av og på

Kjør i SQL Editor for Supabase-prosjektet. Det virker fra neste kall. Tilkoblingene beholdes og virker igjen når
den slås på.

```sql
update user_agent_access set enabled = false, updated_at = now(); -- av
update user_agent_access set enabled = true, updated_at = now();  -- på
```

Bare kalenderen, så agentene fortsatt kan lese oppskrifter og preferanser:

```sql
update feature_switches set enabled = false, updated_at = now() where name = 'agent_calendar'; -- av
update feature_switches set enabled = true, updated_at = now() where name = 'agent_calendar';  -- på
```

## Hva en agent har endret

Brukeren ser det siste døgnet øverst i kalenderen og angrer der. Radene ligger minst 30 dager i `agent_calendar_changes`; eldre rader slettes neste gang en agent endrer kalenderen. De er personlige: slå bare
opp når, hvor mange og om de er angret, ikke innholdet.

```sql
select agent_name, created_at, undone_at from agent_calendar_changes where user_id = '<bruker-id>' order by created_at desc;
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
- **«Brukeren har ikke gitt deg lov til å bruke kalenderen»:** brukeren slår på «Se og endre kalenderen» på kontosiden, under
  «KI-assistenter». Er valget ikke der, er bryteren `agent_calendar` eller `meal_calendar` av.
- **«Kalenderen er endret siden du så den»:** brukeren har endret noe i mellomtiden. Agenten henter kalenderen på nytt.
- **Svaret er 429:** over 60 kall på ett minutt fra samme tilkobling.
- **Svaret er 503:** piloten er slått av, eller databasen eller kontooppslaget svarte ikke. Loggen i Vercel sier hva, uten brukerens data.
- **Et nytt verktøy vises ikke:** KI-tjenestene lagrer verktøylista. Oppdater tilkoblingen der.
