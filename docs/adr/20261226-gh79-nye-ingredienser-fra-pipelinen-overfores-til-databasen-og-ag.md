# ADR 20261226-gh79: Nye ingredienser fra pipelinen overføres til databasen og agentkøen

- Status: Akseptert
- Dato: 2026-12-26
- Bygger på: ADR 0180 (nye ingredienser i agentkøen), ADR 0098 (tilbakeholdte oppskrifter), ADR 0172
  (skrivevakten for «Gjør synlig»), ADR 0025 (fil-id til UUID)

## Kontekst

Pilot B ([#607](https://github.com/peohol/etisk-mat/issues/607)) viste to brutte ledd mellom en
oppskriftskjøring og agentkøen:

1. Pipelinen skriver nye ingredienser til filer, mens agentkøen leser databasen. Bare en manuell
   seed-workflow, sist kjørt 6. juli, flyttet dem over. Etter kjøringen med ni nye ingredienser svarte
   `enqueue_new_ingredient_tasks` derfor at køen var tom. `/admin/ingredients` leser filene, så feilen
   syntes ikke der.
2. Hulloversikten tok med ingrediensene i publiserte oppskrifter og i oppskrifter til vurdering, men ikke
   i oppskrifter holdt tilbake av manglende ingrediensdata. Hullet som stopper oppskriften, ble dermed
   aldri en oppgave.

## Beslutning

1. **Overføringen er en del av køhandlingen.** `enqueue_new_ingredient_tasks` legger først ingrediensene
   som mangler, inn i databasen (`syncPipelineIngredients`): utkastene, og Matvaretabellen-ingrediensene
   `acquire-gaps` har hentet, med bevisene sine. Bare ingredienser en oppskrift i fil-køen bruker, tas
   med, så et utkast som er rettet bort fra oppskriften, ikke blir en oppgave. Det finnes ikke noe eget steg å glemme.
2. **Bare tillegg.** En rad som finnes, endres aldri, så redaktørens og agentenes endringer står.
   Oppskrifter røres ikke, og bare utkast (`draft`) overføres. Har en annen ingrediens samme slug, meldes
   det som `conflicts` og ingenting skrives.
3. **Bare kontrollert innhold.** Kilden er fil-køen i den kjørende utrullingen, altså en sammenslått og
   kontrollert kjørings-PR. Agenten sender ikke inn innhold, og rollen er uendret (koordinator).
   Skrivevakten er den samme som for «Gjør synlig» (`ALLOW_LIVE_PROJECTION`, `DISABLE_LIVE_PROJECTION`).
4. **Tydelig utfall.** Svaret viser hva som ble lagt til (`fromPipeline`). Er overføringen slått av,
   feiler handlingen i stedet for å melde tom kø. Rekker den ikke alt innen tidsgrensen, tar neste kall
   resten (`remaining`).
5. **Hull i tilbakeholdte oppskrifter teller.** `pendingIngredientIds` i referansedataen
   (`sync:reference`) har ingrediensene i oppskrifter til vurdering og i tilbakeholdte. Et utkast teller
   fortsatt først når det er godkjent som ny ingrediens.
6. **Utkast og Matvaretabellen-korpuset har ett felles navnerom** (28.12.2026, PR 909). Slugen er unik i
   databasen. `acquire-gaps` og `acquire` henter derfor ikke en vare som alt er et utkast, og en variant får
   eget navn («Kylling, filet») når basisnavnet er brukt. En test stopper like navn i filene.

## Konsekvenser

- En test sjekker at alle utkast oppskriftene i den committede fil-køen bruker, kommer med. Den ville avdekket feilen.
- En ny kategori eller et nytt navn i filene oppdaterer ikke en ingrediens som alt er overført; det gjøres
  som ellers med redaktørens overlegg.
- Den manuelle seed-workflowen trengs ikke for nye ingredienser.
- At en tilbakeholdt oppskrift går videre når dataene er på plass, er beskrevet i ADR 20261226-z9zq.
