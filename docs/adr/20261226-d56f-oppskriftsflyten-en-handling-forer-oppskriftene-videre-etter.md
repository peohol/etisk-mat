# ADR 20261226-d56f: Oppskriftsflyten: én handling fører oppskriftene videre etter en kjøring

- Status: Akseptert (timesvakten på prøve etter Peders ja, se punkt 6)
- Dato: 2026-12-26
- Bygger på: ADR 0177 (agent-API og kø), ADR 0181 (kjøringslås), ADR 0188 (innsendinger), ADR 0192
  (utføreren), ADR 20261226-gh79 og 20261226-z9zq (nye ingredienser og tilbakeholdte oppskrifter)

## Kontekst

Etter en kjørings-PR måtte noen huske tre til fem kall i riktig rekkefølge, og si fra til Kunnskap
([#696](https://github.com/peohol/etisk-mat/issues/696)). En glemt runde så ut som om ingenting var galt.
I tillegg startet hver innsending fra «Ny oppskrift» sin egen kjøring uten å se om en annen pågikk, så 20
innsendinger kunne gitt 20 samtidige PR-er mot de samme filene.

## Beslutning

1. **Én handling, `advance_recipe_flow`** (`packages/agent-api/src/recipeFlow.ts`), kaller de fire
   `enqueue_*`-handlingene i fast rekkefølge og ber om høyst én kjøring. Den gir ingen ny mulighet:
   koordinatorrollen kan alt gjøre hvert ledd. Den avgjør, kontrollerer og publiserer aldri noe.
2. **Én vei til en kjøring.** «Ny oppskrift», `request_recipe_reruns`, `follow_up_import` og flyten bestiller
   gjennom `requestPipelineRun` (`apps/web/src/lib/agent-api/pipeline-run.ts`). Er en kjøring bedt om og
   ikke tatt i bruk, bestilles ingen ny; det nye venter i databasen til den neste.
3. **Når en kjøring bestilles.** Når minst én oppskrift er klar. En oppskrift venter bare på sine egne
   oppgaver: en oppgave om oppskriften som ikke er avsluttet (også en blokkert som venter på et svar), eller en
   fersk oppgave (under tre timer) om næring eller en ny ingrediens den bruker. En kjøring tar alltid med alt
   som er klart, også løsninger som alt er lagret på en oppskrift som venter, så den låses sammen med de andre.
   Derfor venter kjøringen i inntil tre timer når noen er midt i arbeid eller kontroll på en slik oppskrift.
   Nye innsendinger venter ikke på det. (Endret samme dag: først ventet alle på alle ferske oppgaver, så én
   oppgave uten løsning stoppet også oppskrifter som var klare.)
4. **Én runde er ferdig når PR-en er merget.** Det som bestilles sammen, får samme tidspunkt i
   `recipe_rerun_requests`. Er minst ett av målene tatt i bruk på main, er hele kjøringen ferdig, også om en
   oppskrift ble stående uendret. Ellers regnes den som mislykket etter 12 timer, eller når en innsending ikke
   er tatt inn etter to.
5. **Ærlig stopp.** En oppskrift som alt er kjørt etter siste løsning eller beslutning, bestilles ikke på nytt
   av seg selv. For datahull gjelder det når filene er uendret, eller etter to forsøk på en uke. `attention`
   viser det sammen med kjøringer eldre enn tre timer, ledd som feilet og innsendinger som står fast.
6. **Eier:** timesvakten i Etisk mat Dev kaller handlingen hver time og melder fra om det som venter
   ([runbook](../runbooks/oppskriftsflyten.md)). Det er en ny fullmakt for en planlagt oppgave (AGENTS.md,
   «Mandat og godkjenning» punkt 3). Peder svarte 26.12.2026: på prøve, bare for de fire pilotoppskriftene. Vakten
   avgrenser kallet til dem (`candidateIds`). Er noe utenfor avgrensningen klart, bestilles ingenting
   (`outside_scope`), fordi kjøringen ville tatt det med. Da bestiller koordinatoren en vanlig kjøring. Utenfor
   prøven er koordinatoren i Dev eier. Kunnskap kaller den selv når en runde er ferdig.
   *Etter prøven (26.12.2026):* Peder valgte at vakten bare får drive neste pilot, ikke alle oppskrifter fast.
   Da kaller den uten avgrensning, for ellers kommer nye innsendinger ikke med. Koordinatoren åpner fullmakten
   når Peder har sagt ja til å starte piloten, og lukker den når oppskriftene er vurdert.
7. **Tilbakeholdte oppskrifter** (`blocked_on_ingredients`) får ingen vurderingsoppgave fra flyten: de trenger
   data, og en slik oppgave ville stoppet kjøringen de venter på. Mangler dataene fortsatt, og ingen ledig
   oppgave dekker dem, står oppskriften i `attention` med det den mangler.
8. **Bare koden er rettet** ([#726](https://github.com/peohol/etisk-mat/issues/726)). En oppskrift til vurdering
   uten noe annet å ta i bruk kan bestilles med `codeFix` i `request_recipe_reruns` (PR-en og oppskriftene).
   Kjøringen leser bestillingene fra databasen: står en bestilt oppskrift fortsatt til vurdering når alt annet
   er tatt i bruk, setter `pnpm pipeline rerun-ordered` den tilbake til skåring, én gang per bestilling. Koden
   kan ikke se hvilke oppskrifter en rettelse gjelder, så den som rettet, eller koordinatoren, oppgir dem.
   *Tillegg 26.12.2026* ([#764](https://github.com/peohol/etisk-mat/issues/764)): det gjelder også ferdige
   oppskrifter (`published`), når rettelsen endrer skårene eller forklaringsteksten. De går gjennom hele
   publiseringsgaten og kan bli holdt tilbake. Versjonen som alt er synlig på nettstedet, endres ikke av kjøringen.
   En ferdig oppskrift som en redaktør har endret, avvises: kjøringen skårer filversjonen, ikke den leseren får.
   En ny skåring starter alltid fra oppskriften i `data/pipeline/recipes/`, som er fasiten, og ikke fra en
   eldre arbeidskopi ([#798](https://github.com/peohol/etisk-mat/issues/798)).
9. **En kjørings-PR som stopper, får en eier.** Utførertråden er avsluttet når PR-en er laget. Timesvakten finner
   derfor røde PR-er, konflikter og ubesvarte funn hver time: utførertråden vekkes når det holder å flette inn
   `main`, og koordinatoren peker ut hvem som retter når det trengs kode. (PR 740 ble stående uten eier.)
10. **Oppgaver for hull som er borte, avbrytes av seg selv.** Et hull kan forsvinne uten at noen leverer oppgaven:
    fylt på annen vei, ingrediensen er slått sammen eller ute av bruk, eller godkjent som «ikke aktuelt».
    `enqueue_gap_tasks` avbryter derfor ledige oppgaver uten et åpent hull (de slettes ikke) og melder antallet i
    `cancelled`. Reserverte og blokkerte røres ikke. Kommer hullet tilbake, lages en ny oppgave.
    `enqueue_recipe_issue_tasks` gjør det samme når et oppskriftsproblem er borte, også for blokkerte oppgaver, fordi
    en oppgave om oppskriften selv holder den igjen. Under en kjøring røres ingenting: da er problemlista utdatert.
    `enqueue_new_ingredient_tasks` avbryter på samme måte ledige og blokkerte oppgaver om nye ingredienser som ingen
    oppskrift bruker lenger (tillegg 28.12.2026).
    Kan ikke hele grunnlaget for hullista leses, feiler kallet: en halv liste ville sett ut som at hullene er borte.

## Konsekvenser

- Et glemt ledd tas igjen innen en time. Nye ledd legges til ett sted.
- Kunnskap får én melding per runde, ikke per oppgave, og ingen ny før noe er endret.
- Feiler en kjøring helt, holder den igjen nye kjøringer i inntil 12 timer (2 timer når den skulle ta inn
  innsendinger). Vakten sier fra etter tre timer.
- Uten vakten blir en innsending som kom under en kjøring, stående til neste gang noen kaller handlingen.
  Utføreren henter derfor innsendinger en gang til rett før PR-en.
