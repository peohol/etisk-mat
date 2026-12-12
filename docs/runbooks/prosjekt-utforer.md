# Runbook: Utføreren som prosjekttråd (ADR 0192)

Fil-pipelinen (import, rekjøringer, effektuering av vurderinger) kjøres av den planlagte oppgaven
**«Oppskriftskjøring (utfører)»** i Claude-prosjektet «Etisk mat Dev». Hver kjøring blir en egen tråd
i prosjektet. Arbeidsstegene står i [`routine-oppskriftsimport.md`](routine-oppskriftsimport.md#utfører-prompt).

## Slik bestilles en kjøring

- **Fra nettappen og agent-API-et** (ny oppskrift, «kjør nå», `request_recipe_reruns`,
  `follow_up_import`): `triggerPipelineRun` poster til `ROUTINE_TRIGGER_URL` med
  `ROUTINE_TRIGGER_TOKEN` (Vercel). Disse peker til oppgavens `/fire`-adresse.
- **Fra en tråd i prosjektet:** `fire_trigger` med oppgavens id (står i prosjektminnet). Bruk den bare
  når en kjøring faktisk trengs, og aldri mens en kjøring pågår (se kjøringslåsen i ADR 0181/#549).

## Engangsoppsett (repo-eier)

1. **Miljø:** claude.ai/code → Projects → «Etisk mat Dev» → **Project settings → Environment** →
   velg skymiljøet **«Etisk mat»** (det har Supabase- og Kassalapp-nøklene og riktig nettverkstilgang).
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

Slå på Routinen «Agent-kjøring (etisk-mat)» igjen og sett Routinens gamle URL/token tilbake i Vercel
(tokenet må da regenereres på Routinen). Arbeidsstegene er de samme.
