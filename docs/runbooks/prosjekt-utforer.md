# Runbook: Utføreren som prosjekttråd (ADR 0192)

Fil-pipelinen (import, rekjøringer, effektuering av vurderinger) kjøres av den planlagte oppgaven
**«Oppskriftskjøring (utfører)»** i Claude-prosjektet «Etisk mat Dev». Hver kjøring blir en egen tråd
i prosjektet. Arbeidsstegene står i [`routine-oppskriftsimport.md`](routine-oppskriftsimport.md#utfører-prompt).

## Slik bestilles en kjøring

- **Fra nettappen og agent-API-et** (ny oppskrift, «kjør nå», `request_recipe_reruns`,
  `follow_up_import`, `advance_recipe_flow`): alle går gjennom `requestPipelineRun`, som ikke bestiller noe
  mens en annen kjøring pågår ([oppskriftsflyten](oppskriftsflyten.md)). `triggerPipelineRun` poster til `ROUTINE_TRIGGER_URL` med
  `ROUTINE_TRIGGER_TOKEN` (Vercel). Disse peker til oppgavens `/fire`-adresse.
- **Fra en tråd i prosjektet:** `fire_trigger` med oppgavens id (står i prosjektminnet). Bruk den bare
  når en kjøring faktisk trengs, og aldri mens en kjøring pågår (se kjøringslåsen i ADR 0181/#549).

## Engangsoppsett (repo-eier)

1. **Miljø:** claude.ai/code → Projects → «Etisk mat Dev» → **Project settings → Environment** →
   velg skymiljøet **«Etisk mat»** (det har Supabase- og Kassalapp-nøklene og riktig nettverkstilgang).
   Løypa trenger variablene `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` og `KASSALAPP_API_TOKEN`, og
   nettverkstilgang til `*.supabase.co`, `www.matvaretabellen.no`, `kassal.app` og `en.wikibooks.org`.
2. **API-token:** åpne den planlagte oppgaven «Oppskriftskjøring (utfører)» (prosjektets
   **Scheduled tasks**, eller claude.ai/code/routines) → meny → **Edit** → **Trigger +** → **API**.
   Kopiér **Fire URL**, trykk **Generate token** og kopiér tokenet (vises bare én gang).
3. **Vercel:** prosjektet **etisk-mat-web** → **Settings → Environment Variables**. Endre
   `ROUTINE_TRIGGER_URL` til Fire URL-en og `ROUTINE_TRIGGER_TOKEN` til tokenet (Production og
   Preview). Lagre. Claude redeployer og verifiserer.

## Verifisering

En kjøring er verifisert når tråden har kjørt `pnpm install`, `pnpm pipeline status` og
`intake-submissions` uten feil mot databasen, og enten laget en kjørings-PR med grønn CI eller
avsluttet uten PR fordi det ikke var noe å gjøre.

## Kontroll av kjørings-PR-er

Utføreren kjører ikke lint, typecheck eller testene selv. CI ser at PR-en bare endrer innhold
(`data/pipeline/`, fixturer, genererte datafiler) og kjører testene i pakkene som leser innholdet,
pluss databasetestene for importen; lint, typecheck og bygg utelates (ADR 20261212-d125). Endrer en
kjøring også kode, får den full kodekontroll. Kontrolltråden vurderer innholdet og CI-sammendraget
og gjentar ikke testene. Den faglige kontrollen av innholdet er uendret.

## Tilbakeføring

Den gamle Routinen «Agent-kjøring (etisk-mat)» har vært avslått siden 11.12.2026 og trenger ingen
handling. Faller den planlagte oppgaven ut, kan løypa kjøres i en vanlig prosjekttråd med
[utfører-prompten](routine-oppskriftsimport.md#utfører-prompt); innsendinger ligger trygt i databasen
til noen kjører den.
