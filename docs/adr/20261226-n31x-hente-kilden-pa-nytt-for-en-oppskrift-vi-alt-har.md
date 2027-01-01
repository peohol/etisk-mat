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
   før. Er den synlig på nettstedet, blir den stående der. Oppskriften sammenlignes ikke med seg selv.
4. **Gamle svar gjelder ikke den nye teksten.** Problem-id-er bygger på kandidat og linjenummer, så en gammel
   løsning kunne truffet en annen linje. Nye problemer merkes derfor som åpnet på nytt da kilden ble hentet
   (`reopenedAt`, samme regel som ellers), og en beslutning om hele oppskriften fra før hentingen teller ikke
   (`decidedForEarlierVersion`). Uten det siste kunne en gammel godkjenning publisert den nye versjonen utenom gaten.
   Radene slettes ikke; en ny beslutning erstatter dem.
5. **Bestilles av koordinatoren** med `refetchSource` i `request_recipe_reruns`, som `codeFix`. Bestillingen er en
   egen rad i `recipe_rerun_requests` med prefikset `refetch:`, ved siden av den vanlige låsraden for oppskriften.
   Låsen er dermed den samme for alle bestillinger, og bare én av to samtidige går. Pipelinen leser bestillingen
   fra databasen, én gang per bestilling. Et avbrudd midt i byttet av kildetekst rettes av neste forsøk.
6. **Ingen ny kilde eller fullmakt.** Bare sider crawleren alt har lov til å hente (`crawlableRecipePage`), med
   de samme pausene og høyst ti sider per kjøring. Koordinatoren kunne alt bestille kjøringer, og kan ikke
   publisere mer enn før.
7. **Redaktørendringer og ubrukte beslutninger stopper bestillingen.** En redaktørendring erstatter hele
   ingredienslista, og ville lagt den gamle lista over den nye oppskriften. En beslutning om hele oppskriften som
   ingen kjøring har tatt i bruk, ville sluttet å gjelde (punkt 4): en godkjent oppskrift, som er synlig straks,
   ville forsvunnet fra nettstedet. Den må tas i bruk av en vanlig kjøring først.

## Konsekvenser

- En sjekk som finner en uendret, flyttet eller manglende side, lagres som `sourceCheckedAt`, så kjøringen er
  ferdig og ikke holder nye igjen i tolv timer.
- Løsninger agentene har lagret på den gamle teksten, må avgjøres på nytt hvis spørsmålet fortsatt finnes.
- Stopper lesingen før dedup, står kandidaten i et tidlig steg med den gamle oppskriftsfila. Kontrollene av
  innholdet i `data/pipeline/` hopper over den, fordi arbeidsfilene hører til en annen versjon.
- Mens lesingen er stoppet, regnes oppskriften som holdt tilbake: er den ikke gjort synlig ennå, kan den ikke
  gjøres synlig, og retter som bruker den som underoppskrift, må vente til siden er endret og hentet igjen.
- Admin-siden er ikke låst mens en kjøring pågår. En beslutning tatt der etter hentingen gjelder den nye versjonen,
  selv om redaktøren så den gamle. En godkjenning gitt mellom bestillingen og hentingen slutter å gjelde. Det
  første gjelder også vanlige kjøringer.
- Ingenting sier fra av seg selv når en kildeside endres. Det må oppdages og bestilles.

## Tillegg 28.12.2026: lese en uendret side på nytt (#862)

En feil i koden som leser kilden, kan gjøre at oppskriften mister noe som står der: tidskontrollen leste ikke
«5–10 more minutes», og kikertgryten mistet tiden. Når koden er rettet, er siden uendret, og punkt 1 leste den
ikke på nytt. Koordinatoren kan derfor oppgi PR-en med rettelsen (`codeFixPullRequest` i `refetchSource`). Da går
oppskriften gjennom de samme stegene også når siden er uendret. Bestillingen lagres med prefikset
`refetch:reread:`. Alt annet i beslutningen gjelder likt, også at gamle løsninger må avgjøres på nytt.

## Tillegg 29.12.2026: pakkevekten på en uendret linje beholdes (#985)

Punkt 4 finnes fordi en gammel løsning kunne truffet en annen linje. Den grunnen gjelder ikke når svaret er bundet
til kildens egne ord. Har den forrige versjonen en godkjent vekt for en vanlig norsk pakke («1 bunt basilikum», 13 g),
beholdes den når kildelinjen er ordrett den samme og står bare én gang i begge versjonene, og ingrediensen, antallet,
enheten og tilstanden er like (`withDecidedPackageWeights`). Vekten er slått opp av koden etter repo-eiers regel
og alt kontrollert, så en ny runde ville gitt det samme svaret. Linjene tas vare på i `work/<kandidat-id>/previous-lines.json`.
Alle andre løsninger må fortsatt avgjøres på nytt.

## Tillegg 1.1.2027: en godkjenning gjelder bare versjonen den ble gitt (#794)

Punkt 4 gjaldt bare ny henting. En ferdig oppskrift som ble kjørt på nytt av andre grunner og holdt tilbake av gaten, kunne
fortsatt blitt publisert med godkjenningen av den forrige versjonen. Nå merkes kandidaten med `reworkStartedAt` når den
går fra ferdig tilbake til et tidligere steg, og en beslutning fra før det teller ikke. `advanceCandidate` setter merket,
så det gjelder alle måter å kjøre den på nytt på. Nettstedet, pipelinen og agentkontrollen bruker den samme funksjonen
(`decidedForEarlierVersion`). Som før gjelder en godkjenning ingen kjøring har tatt i bruk ennå, til den er brukt.
