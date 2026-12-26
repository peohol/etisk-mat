# ADR 20261226-n31x: Hente kilden på nytt for en oppskrift vi alt har

- Status: Vedtatt
- Dato: 2026-12-26
- Bygger på: ADR 0051 (crawling), ADR 0052 (statusmaskinen), ADR 0082, ADR 0161, ADR 0181,
  ADR 20261226-0mm0 (lenker i innsendinger), ADR 20261226-d56f (bestilling av kjøringer)

## Kontekst

En kildeside kan bli endret etter at vi hentet den. Wikibooks-siden for potetmos ble skrevet om 08.09.2026,
mens vår oppskrift bygger på teksten fra 17.06.2026
([#786](https://github.com/peohol/etisk-mat/issues/786)). Den gamle teksten oppga ikke porsjoner og bare
mengder per pund potet; den nye har faste mengder og fire porsjoner.

Pipelinen kunne ikke ta inn endringen: en kjent side hentes aldri igjen, statusmaskinen gikk ikke tilbake til
før ekstraksjonen, og oppskriften ville blitt forkastet som et duplikat av seg selv. Å slette oppskriften og
starte på nytt er sletting av innhold, bryter lenker og koblinger, og tar dagens versjon bort imens.

## Beslutning

1. **Samme kandidat leses på nytt.** `pnpm pipeline refetch-ordered` henter siden igjen. Er teksten endret, går
   kandidaten til `prefiltered` og gjennom alle de vanlige stegene og den samme publiseringsgaten. Kandidat-id,
   oppskrifts-id, adresse og opprettelsestid beholdes. `sourceRefetchedAt` settes, og blir hentedatoen i
   oppskriftens kilde.
2. **Dagens versjon står til den nye er lest ferdig.** Oppskriftsfila og resultatene byttes ut samlet når den
   nye oppskriften er godkjent i dedup. Nettstedet viser versjonen i databasen til en redaktør gjør den nye
   synlig (ADR 0157/0172).
3. **Oppskriften forkastes ikke fordi siden er endret.** Er den nye siden ikke en oppskrift, eller ligner den en
   annen rett, stopper kandidaten med en forklaring. Forkasting er endelig, og versjonen vi har, er like god som
   før. Oppskriften sammenlignes ikke med seg selv.
4. **Gamle svar gjelder ikke den nye teksten.** Problem-id-er bygger på kandidat og linjenummer, så en gammel
   løsning kunne truffet en annen linje. Nye problemer merkes derfor som åpnet på nytt da kilden ble hentet
   (`reopenedAt`, samme regel som ellers), og en beslutning om hele oppskriften fra før hentingen teller ikke
   (`decidedBeforeRefetch`). Uten det siste kunne en gammel godkjenning publisert den nye versjonen utenom gaten.
   Radene slettes ikke; en ny beslutning erstatter dem.
5. **Bestilles av koordinatoren** med `refetchSource` i `request_recipe_reruns`, som `codeFix`. Bestillingen er en
   rad i `recipe_rerun_requests` med prefikset `refetch:`, og låser oppskriften som andre bestillinger.
   Pipelinen leser den fra databasen, én gang per bestilling.
6. **Ingen ny kilde eller fullmakt.** Bare sider crawleren alt har lov til å hente (`crawlableRecipePage`), med
   de samme pausene og høyst ti sider per kjøring. Koordinatoren kunne alt bestille kjøringer, og kan ikke
   publisere mer enn før.
7. **Redaktørendringer stopper bestillingen.** De erstatter hele ingredienslista, og ville lagt den gamle lista
   over den nye oppskriften.

## Konsekvenser

- En sjekk som finner en uendret, flyttet eller manglende side, lagres som `sourceCheckedAt`, så kjøringen er
  ferdig og ikke holder nye igjen i tolv timer.
- Løsninger agentene har lagret på den gamle teksten, må avgjøres på nytt hvis spørsmålet fortsatt finnes.
- Stopper lesingen før dedup, står kandidaten i et tidlig steg med den gamle oppskriftsfila. Kontrollene av
  innholdet i `data/pipeline/` hopper over den, fordi arbeidsfilene hører til en annen versjon.
- Ingenting sier fra av seg selv når en kildeside endres. Det må oppdages og bestilles.
