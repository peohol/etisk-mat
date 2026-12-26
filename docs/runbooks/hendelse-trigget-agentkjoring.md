# Runbook: hendelse-trigget agent-kjøring (ADR 0155/0192)

Når admin legger inn en ny oppskrift på `/admin/recipes/new`, varsler web-appen den planlagte
prosjektoppgaven «Oppskriftskjøring (utfører)», så kjøringen starter uten at noen trykker på noe.
Varselet er **best-effort**: er det ikke satt opp eller feiler, ligger innsendingen trygt i databasen,
og agentkøen (`follow_up_import`, ADR 0188) bestiller en ny kjøring etter 30 minutter.

1. Admin lagrer en oppskrift, og raden havner i `recipe_submissions` (status `inbox`).
2. Web-appen POST-er til `ROUTINE_TRIGGER_URL` med `ROUTINE_TRIGGER_TOKEN` som Bearer (Vercel).
   Navnene er historiske; de peker til prosjektoppgaven. Oppsett: [`prosjekt-utforer.md`](prosjekt-utforer.md).
3. Oppgaven starter en prosjekttråd som kjører løypa i
   [`routine-oppskriftsimport.md`](routine-oppskriftsimport.md) og leverer en PR.

De to øvrige headerne endepunktet krever (`anthropic-beta` og `anthropic-version`) settes i koden
(ADR 0158). `ROUTINE_TRIGGER_BETA` overstyrer beta-verdien uten kodeendring.

**Kvittering til admin:** meldingen etter lagring sier om agenten ble varslet, om varslingen ikke er
slått på i miljøet (variabelen mangler, gjelder feil miljø eller krever ny utrulling), eller om
varselet ikke kom fram (feil adresse eller token).

## Feilsøking

**Slik ser du hva som faktisk skjedde (Vercel-funksjonsloggen):** hvert innsendingsforsøk logger én
linje som starter med `[pipeline-trigger]`. Finn den i Vercel → prosjektet **etisk-mat-web** →
**Logs** (filtrer på `pipeline-trigger`):

- `hoppet over … ROUTINE_TRIGGER_URL er ikke satt` → miljøvariabelen mangler (eller appen ble ikke
  redeployet etter at du la den inn). Legg den inn i Vercel og **Redeploy**.
- `utløste utføreren … (HTTP 2xx)` → varselet gikk fram. Ser du likevel ingen kjøring, se
  tabellen under.
- `trigger-URL svarte HTTP 400` → forespørselen mangler noe endepunktet krever. Koden sender nå
  `anthropic-beta` + `anthropic-version` + `text`-body (ADR 0158); sjekk at `ROUTINE_TRIGGER_URL` er
  `/fire`-URL-en og at `ROUTINE_TRIGGER_TOKEN` er satt. Er beta-verdien bumpet av Anthropic, sett
  `ROUTINE_TRIGGER_BETA` i Vercel.
- `trigger-URL svarte HTTP 401/403` → feil/utløpt token. Regenerer tokenet på den planlagte oppgaven og
  oppdater `ROUTINE_TRIGGER_TOKEN` i Vercel.
- `trigger-URL svarte HTTP 4xx/5xx` eller `nådde ikke trigger-URL` → feil URL/token. Dobbeltsjekk URL +
  token fra den planlagte oppgaven.

| Symptom | Årsak | Fiks |
| --- | --- | --- |
| Ingen kjøring startes ved innsending | `ROUTINE_TRIGGER_URL` ikke satt / ikke redeployet | Se `[pipeline-trigger]`-linja i Vercel-loggen. |
| Loggen sier «utløste», men ingen kjøring | Oppgaven er slått av eller har nådd et kjøringstak | Se «siste kjøring» på den planlagte oppgaven. `follow_up_import` bestiller på nytt. |
| Kjøring starter, men gjør ingenting | Innboksen var alt tømt av forrige kjøring | Forventet; kjøringen avslutter uten PR. |
