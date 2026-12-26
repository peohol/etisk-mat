# ADR 0181: Spørsmål på oppskrifter via agentkøen (adminavvikling trinn C)

- Status: Akseptert
- Dato: 2026-12-09
- Relaterte: ADR 0177 (agent-API og agentkø), ADR 0102/0103 (review-problemer og -beslutninger),
  ADR 0122 (revisjonslogg), ADR 0149 (forhåndsvisning), ADR 0170 (fail-closed for ny kjøring),
  ADR 0180 (trinn B), [moderniseringsplanen](../plans/modernisering-2026-12.md) trinn C,
  [runbook](../runbooks/agent-api.md#spørsmål-på-oppskrifter-trinn-c).

## Kontekst

Pipelinen skriver problemer den finner i en oppskrift (`ReviewIssue`) til fil-køen. I dag svarer en
redaktør på dem i `/admin/pipeline/[id]`. Svaret (`ReviewResolution`) lagres i Supabase, og
`apply-review-issues` tar det i bruk i neste kjøring. Moderniseringsplanen (trinn C) skal la agentene
rette slike problemer selv, slik at oppskriften går gjennom gaten uten et menneskelig svar i de fleste
tilfeller.

## Beslutning

1. **Oppgaven.** Koordinatoren legger åpne problemer (uten beslutning) i oppskrifter med status
   `needs_review` inn som `resolve_recipe_issue`-oppgaver (`enqueue_recipe_issue_tasks`). Publiserte
   oppskrifter tas ikke: endringer i dem hører til trinn D.
2. **Avgrensning.** Agentene tar oppskriftsproblemer (mengde, valgfri ingrediens, mengde i notat,
   utstyr, ubrukt ingrediens, stegrekkefølge, beholdere, usikker match, sammensatt ingrediens).
   Datahull (miljø, pris, dyrevelferd, næring) fylles på ingrediensnivå (trinn A) og tas ikke her.
3. **Samme handlinger som admin, minus tall og ny tekst.** Lov: `set_quantity`, `remove`, `edit_steps`,
   `choose_match`, `link_subrecipe`, `dismiss`, `requeue`, avgrenset av hva problemtypen tillater.
   Ikke lov: `enter_data` og `borrow_data` (tall og datalån går gjennom trinn A med deterministiske
   kilder, prinsipp 9) og `incorporate_subrecipe` (ny oppskriftstekst). Et blokkerende problem kan ikke
   avvises av en agent; det skal rettes eller gå til avklaringskøen.
4. **En mengde må stå i oppskriften (prinsipp 9, ADR 0101).** Når agenten setter en mengde
   (`set_quantity`), sjekker koden deterministisk (`quantityFoundInText`) at nøyaktig den mengden kan
   leses ut av oppskriftens egen tekst for linjen: mengden linjen har fra før, notatet og tekstene i
   problemets kontekst. Masse og volum sammenlignes etter omregning til gram/ml («0,3 dl» = 2 ss), og
   `stk` som en ren telling («¼ chili» = 0,25 stk). «Etter smak», relative mengder og tall agenten finner på, gjenfinnes ikke, og forslaget avvises med
   `quantity_not_in_source`. Da gir agenten fra seg oppgaven til avklaringskøen: et anslag uten tall i
   oppskriften er et menneskelig valg. **Endret 2026-12-26 (#616):** Står det et intervall i notatet,
   konteksten eller kildelinjen («1–2 ss»), gjelder høyeste verdi (2 ss) etter repo-eiers beslutning
   ([ADR 0101](0101-deterministic-numbers-and-quantity-cross-check.md) pkt. 5). Nedre verdi, midten og
   mengden linjen har fra før, godtas ikke. Tidligere var valget et spørsmål til redaksjonen.
5. **Ingenting lagres før uavhengig kontroll.** Koden validerer forslaget med de samme reglene som
   admin-skjemaet (`ReviewResolution`-skjemaet, oppslag av valgt ingrediens) og legger den
   deterministiske forhåndsvisningen (ADR 0149) i en `quality_check`. Et forslag som ikke ville endret
   oppskriften avvises. Kontrolløren godkjenner eller underkjenner med `review_recipe_issue`.
   Godkjenning lagrer løsningen i `review_resolutions` bare når problemet er uten beslutning
   (`insertIfAbsent`; en redaktørs beslutning overskrives aldri) og skriver revisjonsloggen. Den ber
   ikke om ny kjøring: hver kjøring blir en egen PR, og i piloten ga fem godkjenninger fire parallelle,
   like kjørings-PR-er. Koordinatoren ber i stedet om ÉN samlet kjøring for alle oppskrifter med
   godkjente, ubrukte løsninger med `request_recipe_reruns` når runden er ferdig. Underkjenning legger problemet tilbake i køen med
   begrunnelsen, eller i avklaringskøen med `block`.
   **Kjøringslås (pilotfunn 2026-12-09):** kjøringen lager problemlista på nytt, så løsninger som ble
   godkjent mens den pågikk, ble foreldreløse (verken tatt med eller fanget opp etterpå). Når en kjøring
   bes om, lagres derfor én rad per oppskrift i `recipe_rerun_requests` med et SHA-256-fingeravtrykk av
   oppskriften og problemlista i fil-køen. Så lenge filene har samme fingeravtrykk (kjørings-PR-en er
   ikke merget) og forespørselen er yngre enn 12 timer, er oppskriften låst: problemene vises ikke i
   køen, forslag og godkjenninger avvises med `rerun_in_progress` (kontrollen leveres som `stale`, uten
   ny kø), og `request_recipe_reruns` ber ikke om en ny kjøring for den (`runningRecipes`). Låsen løses
   av seg selv når PR-en er merget, eller etter 12 timer hvis kjøringen ikke endret noe. Låsen tas
   atomisk FØR kjøringen sendes (unik på oppskrift + fingeravtrykk): en samtidig forespørsel for de
   samme filene får den ikke og sender ingen kjøring (`already_running`). Blir kjøringen likevel ikke
   sendt, slippes egne låser igjen. Utløpte rader for oppskriften ryddes før en ny lås tas.
6. **Forslaget gjelder grunnlaget det ble laget mot.** Problem-id-ene sier hvor og hva, ikke hvilken
   versjon av oppskriften. Forhåndsvisningen får derfor et deterministisk fingeravtrykk (SHA-256 av
   kandidatens oppskrift og id-ene til de lagrede beslutningene for kandidaten som berører det samme:
   samme ingredienslinje, eller stegene og utstyret; en fjernet linje berører alle linjer fordi
   posisjonene flyttes), som følger med kontrolloppgaven. Ved godkjenning regnes det ut på nytt. Avviker
   det, lagres ingenting (`stale_proposal`), og problemet legges tilbake i køen for et nytt forslag.
   Løsninger på andre linjer gjør ikke et forslag utdatert (pilotfunn 2026-12-09). To fulle steglister (`edit_steps`) på samme oppskrift ville
   overskrevet hverandre, så et nytt `edit_steps` avvises (`awaiting_rerun`) mens et lagret venter på
   ny kjøring. Delenheter på en stk-linje («fedd») vises for agenten og beholdes ved ny mengde.
7. **Samme gate som før.** `apply-review-issues` og pipelinen tar løsningen i bruk og kjører oppskriften
   gjennom gaten uendret. `/admin/pipeline/[id]` røres ikke før piloten er verifisert.

## Konsekvenser

- Redaktøren slipper oppskriftsspørsmål som har et klart svar i oppskriften eller kilden; usikre
  tilfeller havner i avklaringskøen.
- Ny kjøring går fortsatt via Routinen til den avvikles. Kommer ikke varselet fram, tar neste kjøring
  løsningen i bruk.
- Lagringen er bare innsetting (`insertIfAbsent` på `issue_id`), så samtidige forslag og
  redaktørbeslutninger kan ikke overskrive hverandre.
