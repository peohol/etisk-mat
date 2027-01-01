# ADR 20270101-djdk: Brukerens KI-agent kan endre kalenderen når brukeren har gitt lov

- Status: Vedtatt. Peder 01.01.2027: «Ja til at KI-agenten kan endre kalenderen også.»
- Dato: 2027-01-01
- Bygger på: [ADR 20261227-hk4j](20261227-hk4j-brukerens-egen-ki-agent-far-egen-lesende-tilgang.md) (lesende tilgang),
  [den tekniske planen](../plans/maltidsplanlegging-teknisk.md), del 7 og leveranse 8

## Kontekst

Brukerens egen KI-agent kunne lese oppskrifter og preferanser, men ikke se eller endre kalenderen. Brukeren måtte legge inn
menyen selv. Skriving skulle få eget samtykke.

## Beslutning

**Tillatelsen er brukerens, og ligger på tilkoblingen.** «Se og endre kalenderen» er av til brukeren slår den på, på
samtykkesiden eller kontosiden, én gang per KI-assistent. Eksisterende tilkoblinger får den ikke. Den ligger på
tilkoblingen (`user_agent_connections.calendar_access`) og ikke i tokenet, så den virker og trekkes tilbake fra neste kall uten
at brukeren må koble til på nytt. OAuth-omfanget er fortsatt `meny.les`. Lesing av kalenderen følger samme tillatelse, fordi en
agent må se planen for å endre den. Notatene om tid, vanskelighet og smak deles ikke.

**Fire verktøy.** `get_calendar`, `propose_dinners` (samme forslag som i appen, fra `proposeForUser`), `change_calendar` og
`undo_calendar_change`. De to første lagrer ingenting. Verktøylista er den samme for alle; uten tillatelse svarer verktøyene hvor
brukeren slår den på.

**Databasen har siste ord.** All skriving går gjennom funksjoner i Postgres som, i samme transaksjon som endringen:

- finner brukeren fra tilkoblingen, aldri fra agenten, og låser tillatelsen til endringen er lagret
- krever at agenten har sett kalenderen slik den er nå (`version`), ellers avvises alt
- gjør alle endringene eller ingen, og stopper det som er låst eller laget
- gir samme svar når den samme bestillingen sendes på nytt
- stopper ved 50 endringer på et døgn

Det som er lov av datoer, rester og to middager samme dag, avgjøres av `calendarChangeProblems` i `packages/domain`. Retter med
noe brukeren unngår, avvises uten et uttrykkelig ønske.

**Angring er å legge tilbake radene.** `agent_calendar_changes` har radene slik de var før og etter endringen, med navnet på agenten.
Ligger alt fortsatt slik agenten etterlot det, legges det gamle tilbake, også tilbehør og rester. Ellers røres ingenting. Brukeren
angrer i kalenderen, også etter at agenten er koblet fra. En agent kan bare angre sine egne endringer. Radene slettes etter 30
dager, når brukeren sletter måltidshistorikken, og med kontoen.

**Synlig, men lavmælt.** Det agentene har endret det siste døgnet, står som én linje øverst i kalenderen, med detaljer og «Angre» bak
den.

**Egen bryter.** `agent_calendar` i `feature_switches` stopper kalenderen for KI-agenter uten å stoppe resten.

## Forkastet

- Et nytt OAuth-omfang: brukeren måtte koblet til på nytt for å slå av og på, og et token kunne hatt en tillatelse brukeren
  hadde trukket tilbake.
- At agenten lager egne forespørsels-id-er: språkmodeller gjenbruker eller bytter dem. Merket på kalenderen sammen med selve bestillingen
  gjør samme nytte.
- Å logge inn som brukeren mot databasen: gir agenten hele brukerøkten.

## Konsekvenser

- Serveren bruker service-nøkkelen også her. Skillet mellom brukere ligger i databasefunksjonene og er testet med to brukere.
- Å registrere noe som laget, endre porsjoner på en planlagt rett, velge tilbehør og endre varige valg gjør brukeren fortsatt selv i appen.
- En ny kolonne i `planned_dishes` må med i `revert_calendar_change`, ellers legges den ikke tilbake.
