# Runbook: hendelse-trigget agent-kjøring (ADR 0155)

Når admin legger inn en ny oppskrift på `/admin/recipes/new`, varsler web-appen Routinens
«kjør nå»-API-trigger, slik at agent-kjøringen starter uten at noen trykker på noe. Varselet er
**best-effort**: er det ikke satt opp (eller feiler), tar Routinens vanlige tidsplan kjøringen i
stedet. Ingenting går tapt – innsendingen ligger trygt i databasen uansett.

## Slik virker det

1. Admin lagrer en oppskrift → raden havner i `recipe_submissions` (status `inbox`).
2. Web-appen POST-er til `ROUTINE_TRIGGER_URL` (med `ROUTINE_TRIGGER_TOKEN` som Bearer hvis satt).
3. Routinen starter, kjører `pnpm pipeline intake-submissions` + status-løypa som vanlig
   (`docs/runbooks/routine-oppskriftsimport.md`), og leverer PR.

**Begrensninger:** Routines har minimum 1-times intervall og et daglig tak (ADR 0053). Dette er
«reager snart», ikke «reager på sekundet».

## Engangsoppsett (repo-eier, ca. 5 minutter)

### 1. Lag API-triggeren på Routinen

1. Gå til **claude.ai/code** → **Routines** (samme sted som Routinen «Agent-kjøring (etisk-mat)» ble
   opprettet, se `agent-routine-oppsett.md`).
2. Åpne Routinen → **Triggers** → legg til **API**-trigger (behold tidsplan-triggeren som fallback).
3. Kopiér **URL-en** (og **token**, hvis triggeren viser en). Det er alt du trenger herfra.

### 2. Legg URL/token inn i Vercel

1. Gå til **vercel.com** → prosjektet **etisk-mat-web** → **Settings** → **Environment Variables**.
2. Legg til:
   - Navn: `ROUTINE_TRIGGER_URL` – Verdi: URL-en du kopierte. Miljø: **Production** (og gjerne Preview).
   - (Hvis triggeren har token) Navn: `ROUTINE_TRIGGER_TOKEN` – Verdi: tokenet.
3. Trykk **Save**. Vercel spør om du vil **redeploye** – gjør det (endringer i miljøvariabler krever
   ny deploy for å virke).

### 3. Verifiser

1. Gå til `www.etiskmat.no/admin/recipes/new`, lim inn en testoppskrift og lagre.
2. Åpne Routinen på claude.ai → **Runs**: en ny kjøring skal dukke opp i løpet av kort tid (innenfor
   Routine-taket). Gjør den ikke det, sjekk at URL-en er riktig limt inn i Vercel og at appen er
   redeployet – og husk at tidsplanen uansett tar innsendingen ved neste planlagte kjøring.

## Feilsøking

**Slik ser du hva som faktisk skjedde (Vercel-funksjonsloggen):** hvert innsendingsforsøk logger én
linje som starter med `[pipeline-trigger]`. Finn den i Vercel → prosjektet **etisk-mat-web** →
**Logs** (filtrer på `pipeline-trigger`):

- `hoppet over … ROUTINE_TRIGGER_URL er ikke satt` → miljøvariabelen mangler (eller appen ble ikke
  redeployet etter at du la den inn). Legg den inn i Vercel og **Redeploy**.
- `utløste Routinen … (HTTP 2xx)` → varselet gikk fram. Ser du likevel ingen kjøring, er det
  Routine-taket (se nederste rad) – den kommer «snart», ikke på sekundet.
- `trigger-URL svarte HTTP 4xx/5xx` eller `nådde ikke trigger-URL` → feil URL/token, eller triggeren
  krever en annen form. Dobbeltsjekk URL + token fra Routinens API-trigger.

| Symptom | Årsak | Fiks |
| --- | --- | --- |
| Ingen kjøring startes ved innsending | `ROUTINE_TRIGGER_URL` ikke satt / ikke redeployet | Sjekk `[pipeline-trigger]`-linja i Vercel-loggen (over). Miljøvariabel-endringer krever **redeploy**. Varselet er en stille no-op uten konfig. |
| Loggen sier «utløste», men ingen kjøring | Routine-tak (min. 1 t intervall / daglig tak) | Forventet (B2) – «reager snart», ikke «på sekundet». Innsendingen ligger trygt i innboksen til neste kjøring. |
| Kjøring starter, men gjør ingenting | Innboksen var alt tømt av forrige kjøring | Forventet – kjøringen avslutter uten PR når det ikke er noe å gjøre. |
| Mange innsendinger, få kjøringer | Routine-tak (min. 1 t intervall / daglig tak) | Forventet (B2). Alle innsendinger tas av neste kjøring (intake er idempotent). |
