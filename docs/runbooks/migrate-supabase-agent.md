# Runbook: kjør Supabase dev-migrering autonomt (agent, via GitHub Actions)

> **Mål:** En KI-agent skal kunne kjøre repoets SQL-migrasjoner mot **DEV/test**-Supabase **helt
> autonomt**, uten at repo-eier rører terminal eller Supabase Studio. Agenten trigger den ferdige
> GitHub Actions-workflowen via GitHub MCP, følger kjøringen, og verifiserer resultatet over HTTPS.
>
> Dette er agent-varianten. Den nettleser-/menneske-orienterte varianten (klikk-for-klikk i GitHub
> og Supabase Studio) ligger i [`migrate-supabase-development.md`](migrate-supabase-development.md).
> Begge bruker samme workflow, samme guards og samme secrets.

**Skal aldri brukes mot produksjon.** Migrasjonene er idempotente (`create ... if not exists` /
`create or replace`), så hele settet kan trygt kjøres på nytt – kun nye objekter opprettes faktisk.

## Hvorfor dette går autonomt (og hvorfor lokal terminal ikke gjør det)

Selve DDL-en (`create table` …) krever en **ekte Postgres-tilkobling** – service-role-nøkkelen snakker
HTTP mot PostgREST og kan ikke kjøre DDL. Agentens egen kjøreomgivelse (sky-sandkasse) slipper som regel
**kun ut HTTPS via en proxy**, så Postgres-porten (5432/6543) er brannmuret der. En **GitHub Actions-
runner** har derimot vanlig utgående nett og når Supabase. Derfor kjøres migreringen på en runner, ikke
fra agentens sandkasse – og agenten styrer det hele via GitHub MCP-verktøyene.

## Forutsetninger (engangs, satt av repo-eier)

GitHub-miljøet `development` må ha disse tre secret-ene (Settings → Environments → development):

| Secret | Beskrivelse |
| --- | --- |
| `SUPABASE_URL` | DEV-prosjektets URL, `https://<ref>.supabase.co`. |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role-nøkkel for DEV. Logges aldri. |
| `SUPABASE_DB_URL` | Postgres connection string (URI). **Må være Session pooler – se under.** Logges aldri. |

### ⚠️ Viktigst: `SUPABASE_DB_URL` MÅ være «Session pooler»-strengen (IPv4)

GitHub-runnere er **IPv4-only**. Supabas **«Direct connection»**-host (`db.<ref>.supabase.co`) finnes
**kun på IPv6** og er derfor **uoppnåelig** fra runneren. Bruk **Session pooler**-strengen, som har en
IPv4-adresse:

```
postgresql://postgres.<ref>:<passord>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
```

- Brukernavn er `postgres.<ref>` (ikke bare `postgres`), host er `aws-0-<region>.pooler.supabase.com`.
- Hentes i Supabase: **Connect** → **Connection string** → fanen **Session pooler**.
- **Passordet bør være kun bokstaver/tall** (ingen `@ # / ? % :` eller mellomrom). Spesialtegn må
  ellers URL-kodes, ellers blir hele strengen en ugyldig URL. Enkleste vei: sett et alfanumerisk
  DB-passord i Project Settings → Database → Reset database password.

Migrerings-scriptet kryssjekker at prosjekt-ref i `SUPABASE_DB_URL` matcher `SUPABASE_URL` (godtar både
`postgres.<ref>`-pooler-brukernavn og `db.<ref>`-host), så pooler-strengen passerer guarden fint.

## Slik kjører agenten migreringen (autonomt)

### 1. Trigg workflowen i write-modus

Bruk GitHub MCP-verktøyet `mcp__github__actions_run_trigger`:

```
method:      run_workflow
owner:       peohol
repo:        etisk-mat
workflow_id: migrate-supabase-development.yml
ref:         main          # eller en feature-gren for å teste en endring i kjøreren før merge
inputs:      { "confirm_target": "DEV", "dry_run": "false", "allow_migrate": "true" }
```

Alle tre input-ene må settes for faktisk migrering. Utelat dem (eller la `dry_run` stå) → dry-run.
Kjør gjerne en `dry_run: true` først for å se planen/kjørerekkefølgen uten å røre databasen.

> **Tips:** Endrer du *selve migreringskjøreren* (`packages/repository/src/migrate/*`), kjør workflowen
> med `ref` satt til feature-grenen din **før** merge – workflow_dispatch fra en gren leser samme
> `development`-secrets, så du kan verifisere fiksen ende-til-ende først.

### 2. Følg kjøringen

- Finn siste run: `mcp__github__actions_list` → `list_workflow_runs` (resource_id =
  `migrate-supabase-development.yml`). Hent `id` på øverste run.
- Jobben kjører preflight (lint/typecheck/test, ~3 min) før migreringssteget, men hopper over den
  når nøyaktig samme kodeversjon allerede er kontrollert grønt i CI med full kontroll (typisk rett
  etter merge av en PR med migrasjon; ADR 20261212-d125). Step Summary sier hvilken kjøring som ble gjenbrukt. Poll med
  `list_workflow_jobs`, og les loggen med `mcp__github__get_job_logs` (`return_content: true`).
- **Suksess** ser slik ut i loggen:
  ```
  → kjører 20260626130000_recipe_submissions.sql
    ✓ 20260626130000_recipe_submissions.sql
  Kjørt 37 av 37 migrasjoner. Resultat: OK.
  ```
  Scriptet stopper ved **første** SQL-feil og rapporterer hvilken fil som feilet.

### 3. Verifiser resultatet over HTTPS (PostgREST, service-role)

Agentens sandkasse kan ikke snakke Postgres, men når PostgREST over HTTPS. Service-role-nøkkelen omgår
RLS, så en spørring bekrefter at en ny tabell finnes (admin-tabeller har RLS på uten policyer):

```bash
curl -s -o /dev/null -w "%{http_code}\n" \
  -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  "$SUPABASE_URL/rest/v1/<tabellnavn>?select=*&limit=0"
# 200 = tabellen finnes. En ikke-eksisterende tabell gir 404 + "PGRST205 Could not find the table".
```

Bruk `select=*` (skjema-agnostisk) – ikke en konkret kolonne som `id`. Flere tabeller har komposittnøkler
uten `id`-kolonne (f.eks. `recipe_steps`), og `select=id` ville da gi en kolonnefeil selv om migreringen
lyktes. `limit=0` returnerer en tom liste raskt; vi bryr oss kun om HTTP-statusen.

## Sikkerhetsbarrierer (migrering nektes hvis én feiler)

Håndheves både i workflowen og i scriptet (`devMigrate.ts`):

- `dry_run` ≠ `false` → dry-run. `allow_migrate` ≠ `true` → dry-run.
- `confirm_target` ≠ `DEV` → blokkert. `NODE_ENV=production` → blokkert.
- `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` mangler → blokkert.
- `SUPABASE_DB_URL` mangler → tydelig feil (ingenting kjøres).
- `SUPABASE_DB_URL` peker på et **annet** prosjekt enn `SUPABASE_URL` → blokkert (mot forvekslet secret).

Host logges (aldri nøkkel/connection-string). URL som ikke åpenbart ser ut som dev gir kun en advarsel.

## Feilsøking (eksakte feil → årsak → fiks)

| Feil i loggen | Årsak | Fiks |
| --- | --- | --- |
| `getaddrinfo ENOTFOUND db.<ref>.supabase.co` | Direct-host er IPv6-only; runner/sandkasse er IPv4-only | Bruk **Session pooler**-strengen i `SUPABASE_DB_URL`. |
| `connect ENETUNREACH <ipv6-adresse>:5432` | Samme: prøver å nå direct-hostens IPv6 | Bruk **Session pooler**-strengen. |
| `password authentication failed for user "postgres"` | DB-passordet er feil/rotert | Reset DB-passord i Supabase og oppdater secret-en. |
| `Invalid URL` | Connection-stringen er ikke en gyldig URL (spesialtegn i passord ukodet, eller rester av `<region>`/`[YOUR-PASSWORD]`) | Bruk et **alfanumerisk** DB-passord; sjekk at ingen plassholdere/mellomrom står igjen. |
| `self-signed certificate in certificate chain` | `pg` tolket `sslmode=require` som `verify-full`; poolerens cert er ikke i Node sitt CA-lager | **Allerede løst i koden** (`stripSslModeFromConnectionString` i `migratePgExecutor.ts`, PR #302). Sørg for at fiksen er i grenen workflowen kjøres fra. |

Det finnes **ingen** automatisk rollback. Ved feil: rett årsaken og kjør på nytt (idempotent), eller
nullstill dev-databasen og migrér på nytt.

## Etter migrering

Først **etter** vellykket migrering kan Matvaretabellen dev-seed kjøres (start alltid med seedens
dry-run). Se [`seed-matvaretabellen-dev.md`](seed-matvaretabellen-dev.md). Husk å oppdatere `TODO.md`
hvis migreringen var en forutsetning for en oppgave der.
