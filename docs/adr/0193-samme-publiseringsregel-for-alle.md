# ADR 0193: Samme publiseringsregel for alle oppskrifter – åpne advarsler holder igjen

- Status: Akseptert
- Dato: 2026-12-11
- Bygger på: ADR 0102/0103 (problemkort), ADR 0148 (overstyring), ADR 0157 (live-allowlist),
  ADR 0181 (kjøringslås), ADR 0187 (agentvurdering), ADR 0190 (publiseringsklar)

## Kontekst

Publiseringsgaten i pipelinen holdt bare igjen oppskrifter med *blokkere*. *Advarsler* som ubrukt
utstyr, ubrukt ingrediens, uklar beholder og feil rekkefølge i stegene stoppet ingenting, så en kjøring
kunne publisere en oppskrift og legge den på den levende allowlisten mens slike kort sto åpne. Det
skjedde med Rød linsesuppe i kjørings-PR #547 (pilotfunn trinn C). Repo-eier ba 2026-12-11 om at samme
regel skal gjelde alle oppskrifter.

## Beslutning

1. **Alle åpne problemer holder igjen**, både blokkere og advarsler, unntatt datahull systemet løser
   selv (`DATA_GAP_ISSUE_KINDS`: næring, klima, pris, dyrevelferd, kcal-skalering). Regelen står ett
   sted, `holdsPublication` i packages/domain, og brukes av publiseringsgaten i review-steget og av
   overstyringsvarselet i admin (`openBlockerIssues`).
2. **Datahullene sjekkes levende**, som før (ADR 0190): «Gjør synlig» krever at alle hull er fylt eller
   godkjent «ikke aktuelt» i databasen. Problemkortene i fil-køen er et øyeblikksbilde fra kjøringen og
   ville ellers holdt igjen oppskrifter hvis hull alt er lukket.
3. **En avvist advarsel forblir avvist.** Problem-id-ene er deterministiske. Når review-steget finner
   en advarsel som tidligere er avvist (av agent med kontroll, eller redaktør), beholder den status
   `dismissed` (`carryOverDismissedWarnings`), men bare når id, gjenstand (ingrediens, linje, steg,
   utstyr) og forklaring er like. Har en annen ingrediens flyttet inn på samme linje, er det et nytt
   problem. En blokker kan ikke avvises bort og forblir åpen.
4. **Ny kjøring etter enhver beslutning.** Når `apply-review-issues` tar i bruk en beslutning for en
   oppskrift til vurdering, re-inntas den alltid (også ved avvisning, fjerning og stegretting), så
   gaten vurderer den på nytt.
4. Holdt igjen betyr `needs_review`. Agentene løser kortene via agentkøen (`list_recipe_issues`,
   `resolve_recipe_issue` med kontroll) og ber om ny kjøring; ingen ny adminprosess. Menneskelig
   «Overstyr og publiser likevel» (ADR 0148) består.

## Konsekvenser

- Ingen oppskrift kommer på den levende allowlisten med åpne redaksjonelle kort.
- Oppskriftene som står på allowlisten 2026-12-11 har bare datahull-kort i filene, og hullene er lukket
  i databasen; ingen må fjernes. Rød linsesuppe er fortsatt publisert. Den gamle stegrettingen for
  linsesuppen (`3fd0ffcf…`, ubrukt kniv) gjelder et kort som ikke lenger finnes: kniv er et
  standardredskap som ikke varsles, og dagens steg bruker alt utstyret.
- Kjøringer kan sende flere oppskrifter til vurdering enn før. Det er tilsiktet.
