# Runbook: hendelse-trigget agent-kjøring (ADR 0155)

> **Fra ADR 0192:** `ROUTINE_TRIGGER_URL`/`ROUTINE_TRIGGER_TOKEN` peker til den planlagte
> prosjektoppgaven «Oppskriftskjøring (utfører)», ikke Routinen. Oppsettet står i
> [`prosjekt-utforer.md`](prosjekt-utforer.md). Resten av denne fila gjelder fortsatt, men les
> «Routinen» som «utføreren».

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
3. Kopiér **URL-en** (`/fire`-endepunktet) OG trykk **Generate token** og kopiér **tokenet**
   (`sk-ant-oat01-…`) med en gang – det vises bare denne ene gangen. Begge to trengs.

### 2. Legg URL/token inn i Vercel

1. Gå til **vercel.com** → prosjektet **etisk-mat-web** → **Settings** → **Environment Variables**.
2. Legg til:
   - Navn: `ROUTINE_TRIGGER_URL` – Verdi: `/fire`-URL-en du kopierte. Miljø: **Production** (og gjerne Preview).
   - Navn: `ROUTINE_TRIGGER_TOKEN` – Verdi: tokenet (`sk-ant-oat01-…`). Påkrevd – endepunktet krever bearer-token.
3. Trykk **Save**. Vercel spør om du vil **redeploye** – gjør det (endringer i miljøvariabler krever
   ny deploy for å virke).

> De to øvrige headerne endepunktet krever (`anthropic-beta` + `anthropic-version`) settes automatisk
> i koden (ADR 0158) – du trenger ikke gjøre noe med dem. Skulle Anthropic bumpe beta-verdien senere,
> kan den overstyres uten kodeendring via miljøvariabelen `ROUTINE_TRIGGER_BETA`.

### 3. Verifiser

1. Gå til `www.etiskmat.no/admin/recipes/new`, lim inn en testoppskrift og trykk **Legg i innboks**.
2. **Les den grønne/gule meldingen øverst med en gang** (ADR 0158 – du trenger IKKE serverloggen):
   - «… **agenten er varslet** om å starte snart» → varslingen gikk fram. ✅ Ser du likevel ingen
     kjøring, er det Routine-taket (kommer «snart», ikke på sekundet).
   - «… **ikke slått på i dette miljøet** ennå» → `ROUTINE_TRIGGER_URL` når ikke appen. Vanligste
     årsak: variabelen ble lagt inn i feil miljø (må minst gjelde **Production**), eller appen ble
     ikke **redeployet** etterpå. Fiks i Vercel og redeploy.
   - «… varselet **kom ikke fram** (feil adresse eller tilgang)» → URL-en eller tokenet er feil, eller
     Routine-triggeren forventer en annen form. Dobbeltsjekk URL + token fra Routinens API-trigger.
3. Åpne Routinen på claude.ai → **Runs**: ved «agenten er varslet» skal en ny kjøring dukke opp innen
   kort tid (innenfor Routine-taket). Uansett utfall er innsendingen trygt lagret – tidsplanen tar den
   ved neste planlagte kjøring.

## Feilsøking

**Slik ser du hva som faktisk skjedde (Vercel-funksjonsloggen):** hvert innsendingsforsøk logger én
linje som starter med `[pipeline-trigger]`. Finn den i Vercel → prosjektet **etisk-mat-web** →
**Logs** (filtrer på `pipeline-trigger`):

- `hoppet over … ROUTINE_TRIGGER_URL er ikke satt` → miljøvariabelen mangler (eller appen ble ikke
  redeployet etter at du la den inn). Legg den inn i Vercel og **Redeploy**.
- `utløste Routinen … (HTTP 2xx)` → varselet gikk fram. Ser du likevel ingen kjøring, er det
  Routine-taket (se nederste rad) – den kommer «snart», ikke på sekundet.
- `trigger-URL svarte HTTP 400` → forespørselen mangler noe endepunktet krever. Koden sender nå
  `anthropic-beta` + `anthropic-version` + `text`-body (ADR 0158); sjekk at `ROUTINE_TRIGGER_URL` er
  `/fire`-URL-en og at `ROUTINE_TRIGGER_TOKEN` er satt. Er beta-verdien bumpet av Anthropic, sett
  `ROUTINE_TRIGGER_BETA` i Vercel.
- `trigger-URL svarte HTTP 401/403` → feil/utløpt token. Regenerer tokenet på Routinens API-trigger og
  oppdater `ROUTINE_TRIGGER_TOKEN` i Vercel.
- `trigger-URL svarte HTTP 4xx/5xx` eller `nådde ikke trigger-URL` → feil URL/token. Dobbeltsjekk URL +
  token fra Routinens API-trigger.

| Symptom | Årsak | Fiks |
| --- | --- | --- |
| `HTTP 400` i loggen / «varselet kom ikke fram» | Manglende beta-header eller feil body/URL | Løst i kode (ADR 0158: `anthropic-beta` + `anthropic-version` + `text`). Sjekk at URL-en er `/fire`-endepunktet og at token er satt. |
| Ingen kjøring startes ved innsending | `ROUTINE_TRIGGER_URL` ikke satt / ikke redeployet | Sjekk `[pipeline-trigger]`-linja i Vercel-loggen (over). Miljøvariabel-endringer krever **redeploy**. Varselet er en stille no-op uten konfig. |
| Loggen sier «utløste», men ingen kjøring | Routine-tak (min. 1 t intervall / daglig tak) | Forventet (B2) – «reager snart», ikke «på sekundet». Innsendingen ligger trygt i innboksen til neste kjøring. |
| Kjøring starter, men gjør ingenting | Innboksen var alt tømt av forrige kjøring | Forventet – kjøringen avslutter uten PR når det ikke er noe å gjøre. |
| Mange innsendinger, få kjøringer | Routine-tak (min. 1 t intervall / daglig tak) | Forventet (B2). Alle innsendinger tas av neste kjøring (intake er idempotent). |
