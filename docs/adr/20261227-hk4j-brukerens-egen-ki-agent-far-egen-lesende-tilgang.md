# ADR 20261227-hk4j: Brukerens egen KI-agent får egen, lesende tilgang

- Status: Vedtatt
- Dato: 2026-12-27
- Beslutningstaker: repo-eier (bestillingen av etappe 1, [#835](https://github.com/peohol/etisk-mat/issues/835))
- Bygger på: [planen for måltidsplanlegging](../plans/maltidsplanlegging-og-bruker-mcp.md),
  [ADR 20261226-jks2](20261226-jks2-bilder-fra-chatgpt-som-private-forslag-med-innlogging.md) (innlogging for ChatGPT) og
  ADR 0177 (agent-API)

## Kontekst

En vanlig bruker skal kunne koble sin egen KI-agent til Etisk mat og få hjelp til en ukemeny. Agenten står for
samtalen, og brukeren betaler for den selv. Etisk mat står for oppskrifter, tall, tilgang og kontroll. Agent-API-et
er laget for redaksjonelle agenter og har ingen bruker. Piloten skal bare lese og beregne.

## Beslutning

**Egen inngang.** `/api/bruker/mcp` har egen innlogging, egne tabeller og egen verktøyliste. Den deler ingen kode
med agent-API-et som avgjør tilgang, og et token fra den ene er ukjent i den andre. En administrator som kobler til
sin agent, får derfor det samme som alle andre. Protokollen (`packages/mcp`) og OAuth-reglene (`lib/oauth`) er felles,
så en feil rettes ett sted.

**Brukeren kommer fra tokenet.** Samtykket gis på `/konto/koble-til` av den som er logget inn. Ingen verktøy tar
imot en bruker-id. Ved hvert kall slås både tilkoblingen og kontoen opp, og så lenge nettstedet er stengt, kreves det
at kontoen har tilgang til det (`maySeeClosedSite`). Levetider, engangsbruk og gjenbruk er som i ADR 20261226-jks2.
En tilkobling har høyst 60 kall i minuttet. Brukeren kobler fra på kontosiden, og sletting av kontoen sletter
tilkoblingene.

**Bryter.** `user_agent_access.enabled` stopper hele piloten med en gang, uten utrulling
([runbook](../runbooks/brukerens-ki-agent.md)).

**Samme regler som nettstedet.** Verktøyene bruker de samme funksjonene som sidene: `filterRecipes`,
`partitionByExclusions`, `matchRecipesByPantry`, `aggregateShoppingList` og `checkMenu`. Bare synlige oppskrifter
kommer med. Det brukeren unngår i profilen, skjuler retter i søket og kontrolleres som krav i hver meny.

**Svarene er korte og ærlige.** Tallene er avrundet som på nettstedet, og forbeholdet står i selve verdien
(«god (ca. 72)», «foreløpig (ca. 60)», «minst …», «ukjent»), så det ikke forsvinner når agenten gjengir det. Søket sier hvor mange
retter som er utelatt fordi en opplysning mangler, og hvilket kriterium som gir flere treff.

**Klienter.** ChatGPT og Claude. En ny tjeneste er én linje i `lib/user-agent/oauth.ts`: domenet og den nøyaktige
tilbakeadressen. Klienter som må registrere seg selv, støttes ikke.

## Forkastet

- Nye roller i agent-API-et: en feil i en rolleliste kunne gitt en bruker redaksjonelle handlinger.
- Supabase Auth som OAuth-server: ville gitt agenten hele brukerøkten, som også kan skrive.
- At Etisk mat setter sammen menyen selv: krever egen modell og egen kostnad.

## Konsekvenser

- Serveren leser brukerens valg med service-nøkkelen, som går utenom radsikkerheten. Skillet mellom brukere ligger
  derfor i `authenticateUserAgent` og `loadMenuData`, og er testet med to brukere.
- Det agenten henter, også allergier, behandles av tjenesten brukeren har valgt. Samtykkesiden sier det.
- Aktiv tid, holdbarhet, pakninger og mengden brukeren har hjemme finnes ikke i dataene. Verktøyene sier fra.
- Skriving skal ha eget samtykke. Kalenderen: [ADR 20270101-djdk](20270101-djdk-brukerens-ki-agent-kan-endre-kalenderen-nar-brukeren-har-git.md).
