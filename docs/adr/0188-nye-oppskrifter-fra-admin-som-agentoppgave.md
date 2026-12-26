# ADR 0188: Nye oppskrifter fra admin får en oppfølgingsoppgave i agentkøen (adminavvikling trinn E)

- Status: Akseptert
- Dato: 2026-12-10
- Relaterte: ADR 0053 (Routine-kjøring), ADR 0177 (agent-API og agentkø), ADR 0187 (trinn D),
  [moderniseringsplanen](../plans/modernisering-2026-12.md) trinn E,
  [runbook](../runbooks/agent-api.md#nye-oppskrifter-fra-admin-trinn-e).

## Kontekst

`/admin/recipes/new` lagrer en innsending (`recipe_submissions`) og trigger Routinen, som kjører
`pnpm pipeline intake-submissions` og deretter pipelinen. Planen (trinn E) sier at skjemaet skal
opprette en agentoppgave (`import_recipe`) i stedet. Men importen (lese kilden, standardisere, skrive
filer, åpne PR) er fortsatt en jobb for Routinen: ingen agent i køen kan skrive filer i repoet ennå.
Å fjerne Routine-triggeren nå ville stoppe importen.

Det som mangler i dag, er at noen ser etter innsendingen etterpå. Feiler triggeren, eller blir
Routinen aldri ferdig, blir innsendingen stående i innboksen uten at noen merker det.

## Beslutning

1. **Routinen importerer fortsatt.** Skjemaet trigger Routinen som før. I tillegg legges en
   `import_recipe`-oppgave (`subjectType: submission`) i agentkøen. Feiler køen, lagres innsendingen
   likevel (oppgaven er en tilleggskontroll, ikke en forutsetning).
2. **Tilstanden utledes, ikke lagres.** Innsendingen er `waiting_for_intake` (i innboksen),
   `external_source` (har en ekstern kilde-URL og må importeres som vanlig crawling), `taken_in`
   (tatt inn, men ingen kandidat ennå), `in_pipeline` (en kandidat i pipelinen peker på innsendingen
   via `sourceUrl`) eller `discarded`. Koblingen kandidat → innsending går gjennom
   `submissionSourceUrl`/`submissionIdFromSourceUrl` i `packages/domain`, samme funksjon som intake bruker.
3. **Oppfølgingen** (`follow_up_import`, kunnskap/koordinator) avslutter oppgaven når innsendingen er i
   pipelinen eller forkastet. Har den ventet i over 30 minutter, ber den om én ny kjøring. Den er
   blokkert (til redaksjonen) når innsendingen har en ekstern kilde eller har stått fast i over 24 timer.
4. **Én kjøring om gangen per innsending.** En ny kjøring låses i `recipe_rerun_requests` med nøkkelen
   `submission:<id>` i 2 timer, samme lås som trinn C/D bruker (ingen migrasjon). Blir kjøringen ikke
   sendt, slippes låsen. Trinn C/D-låsene ser bort fra disse radene.
5. **Koordinatoren kan fange opp gamle innsendinger** med `enqueue_recipe_import_tasks`, som legger inn
   oppgaver for innsendinger som ikke er i pipelinen og ikke forkastet.
6. **Routinen avvikles ikke her.** Når en agent i køen kan gjøre selve importen, flyttes triggeren dit
   (plan steg 6). Først da fjernes Routine-kallet i skjemaet.

## Konsekvenser

- En innsending kan ikke lenger forsvinne stille: den blir enten importert, forsøkt på nytt
  (høyst hver 2. time per innsending), eller lagt fram for redaksjonen. Oppfølgingsoppgaven leveres
  etter hver runde; koordinatoren legger den inn igjen med `enqueue_recipe_import_tasks` så lenge
  innsendingen ikke er i pipelinen.
- Ingen nye tabeller eller migrasjoner. `import_recipe` finnes allerede i oppgavetypene.
- Selve importen er uendret og kjøres fortsatt av Routinen med fil-håndtrykk og PR.

## Pilot E (2026-12-26, #607)

En ekte oppskrift (French Toast fra Wikibooks Cookbook) ble sendt inn i «Ny oppskrift» og fulgt opp i
agentkøen. Skjemaet ble kjørt uten adressen til utføreren, så den direkte bestillingen gikk ikke
frem, og oppfølgingen fikk vist hva den er til for: `follow_up_import` bestilte kjøringen kl. 06:28 UTC, og
oppskriften lå i pipelinen kl. 06:39. Tre innsendinger til fulgte med i samme kjøring. Alle oppfølgingsoppgavene er avsluttet som `in_pipeline`.

Innholdet ble lest mot en fasit skrevet på forhånd. Avvikene (anslått porsjonstall og skivevekt, grove
kategorier) er rettet i pilotkladdene og følges opp i #674. Ingen av de fire er publisert.
