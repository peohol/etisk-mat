# Runbook: manuell Supabase-migrering mot development

> **Status:** migreringen er **forberedt, men ikke kjørt**. Live Supabase er fortsatt ikke koblet til i
> CI. Denne runbooken beskriver hvordan en repo-eier MANUELT kan kjøre repoets SQL-migrasjoner mot et
> eget **dev/test** Supabase-prosjekt – fra **GitHub Actions i nettleseren** (manuell
> `workflow_dispatch`) eller fra lokal terminal. Standard er dry-run; faktisk migrering krever eksplisitt
> opt-in. Skal **aldri** brukes mot produksjon.
>
> **Skal en KI-agent kjøre migreringen autonomt (uten manuell handling)?** Se den agent-orienterte
> runbooken [`migrate-supabase-agent.md`](migrate-supabase-agent.md) – samme workflow og secrets, men
> trigget via GitHub MCP, med verifisering over HTTPS og feilsøkingstabell.

## Formål

Kjøre migrasjonene i `supabase/migrations/` (i tidsstemplet rekkefølge) mot et tomt Supabase
**dev/test**-prosjekt, slik at tabeller/RPC/RLS finnes **før** dev-seed. Dette er **ikke** seeding (ingen
data skrives) og **ikke** produksjon. Migrasjonene er skrevet idempotent (`create ... if not exists` /
`create or replace`), så en ny kjøring er trygg.

## Rekkefølge (viktig)

1. **Først:** denne migreringsworkflowen (oppretter skjema/tabeller/RPC).
2. **Deretter:** Matvaretabellen dev-seed-workflowen (`docs/runbooks/seed-matvaretabellen-dev.md`) –
   først som dry-run. Seed forutsetter at migrasjonene er kjørt.

## 1. Opprett et Supabase dev/test-prosjekt

1. Opprett et **eget** Supabase-prosjekt (ALDRI produksjon) på <https://supabase.com>.
2. Noter prosjektets:
   - **Project URL** – `https://<ref>.supabase.co` (Project Settings → API).
   - **service_role**-nøkkel (Project Settings → API → `service_role`, secret). Omgår RLS – behandles
     som en hemmelighet, eksponeres aldri til klient.
   - **Database connection string** (URI) – Project Settings → Database → Connection string → **URI**.
     Den ser ut som `postgresql://postgres:<db-password>@db.<ref>.supabase.co:5432/postgres`. Legg på
     `?sslmode=require` om den ikke allerede er der. Dette er det som faktisk kjører DDL-en (se under).

> **Hvorfor trengs connection-stringen?** Service-role-nøkkelen snakker HTTP mot PostgREST og kan **ikke**
> kjøre DDL (`create table` …). Migrasjonene kjøres derfor over en ekte Postgres-tilkobling
> (`SUPABASE_DB_URL`). Se `packages/repository/src/testing/postgres.ts`.

## 2. Sett opp GitHub Environment `development`

1. **Settings → Environments → New environment** → navn: `development`. (Samme miljø som dev-seed-
   workflowen.) Vurder *Required reviewers* for ekstra kontroll før migrering.
2. **Legg secrets i miljøet** `development` (Settings → Environments → development → Secrets):

   | Secret | Påkrevd | Beskrivelse |
   | --- | --- | --- |
   | `SUPABASE_URL` | ja | Dev-prosjektets URL (`https://<ref>.supabase.co`). |
   | `SUPABASE_SERVICE_ROLE_KEY` | ja | service_role-nøkkel for dev-prosjektet. Logges aldri. |
   | `SUPABASE_DB_URL` | ja (for faktisk migrering) | Postgres connection string (URI) med `sslmode=require`. Logges aldri. |

   `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` kreves av guarden (bekrefter at et mål er konfigurert).
   `SUPABASE_DB_URL` brukes til selve DDL-en og kreves kun ved faktisk migrering (ikke i dry-run).

Legg **ALDRI** ekte nøkler i repoet. Bruk GitHub Environment-secrets (eller `.env` lokalt, gitignored).

## 3. Kjøre dry-run fra browser (kjører ingenting)

1. **Actions → «Supabase dev-migrering (manuell)» → Run workflow.**
2. La `dry_run` stå på `true`. Skriv `DEV` i `confirm_target` (feltet er påkrevd).
3. Kjør. Workflowen kjører preflight (lint/typecheck/test – hoppes over når samme kodeversjon alt er
   kontrollert grønt i CI) og migrerings-scriptet i dry-run, og skriver
   en **Step Summary** med modus, mål (host – aldri nøkkel), antall migrasjonsfiler og hele
   kjørerekkefølgen. **Ingenting** kjøres mot databasen.

## 4. Kjøre faktisk migrering fra browser (eksplisitt opt-in mot DEV)

1. Run workflow med:
   - `dry_run` = **false**
   - `allow_migrate` = **true**
   - `confirm_target` = **DEV**
2. Workflowen tillater migrering KUN når alle tre er satt som over. Migrerings-scriptets egne barrierer
   må også passere (defense-in-depth): `NODE_ENV != production`, `SUPABASE_URL` +
   `SUPABASE_SERVICE_ROLE_KEY` til stede, og en gyldig `SUPABASE_DB_URL`/`DATABASE_URL`.
3. Scriptet kjører hver migrasjonsfil i sortert rekkefølge og **stopper ved første SQL-feil**. Step
   Summary viser hvilke filer som ble kjørt og om kjøringen var vellykket.

Hvis `dry_run=false` + `allow_migrate=true`, men `confirm_target` ikke er `DEV`, **stopper** workflowen
med en feil før migrering. Alt annet (inkl. default) kjører som dry-run.

### Sikkerhetsbarrierer (migrering nektes hvis en feiler)

- `dry_run` er ikke `false` → dry-run.
- `allow_migrate` er ikke `true` → dry-run.
- `confirm_target` er ikke `DEV` → blokkert.
- `NODE_ENV=production` → blokkert.
- `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` mangler → blokkert.
- `SUPABASE_DB_URL` / `DATABASE_URL` mangler → tydelig feil (ingen tilkobling, ingenting kjøres).
- `SUPABASE_DB_URL` peker på et **annet** Supabase-prosjekt enn `SUPABASE_URL` (ulik prosjekt-ref) →
  blokkert (defense-in-depth mot at en forvekslet connection string migrerer feil database, mens
  `confirm_target`/loggingen gjelder `SUPABASE_URL`).

Hvis URL-en ikke åpenbart ser ut som dev/test, vises en **advarsel** (ikke en blokkering) – kontrollér
manuelt at du ikke peker på produksjon. Det samme gjelder hvis prosjekt-ref ikke kan utledes fra
DB-tilkoblingen (f.eks. localhost/self-hosted): da advares det i stedet for å blokkere. Hosten logges,
men nøkkelen/connection-stringen logges aldri.

## 5. Verifisere at tabellene finnes

Etter en vellykket migrering, i Supabase Studio (dev-prosjektet):

- **Table Editor / Database → Tables:** forvent bl.a. `source_records`, `source_snapshots`,
  `evidence_items`, `ingredients`, `ingredient_evidence`, `ingredient_aliases`, `recipes`,
  `recipe_ingredients`, `provenance_runs`, `agent_steps`, `agent_outputs`, `scores`,
  `attribute_provenance` (+ join-tabeller). RLS skal være aktivert (uten policyer ⇒ kun service-role).
- **Database → Functions:** forvent RPC-ene `*_ingredient_with_evidence`, `*_recipe_with_ingredients`,
  `*_provenance_run`, `*_attribute_provenance` (server-only; `EXECUTE` kun for `service_role`).
- Rask SQL-sjekk (SQL Editor):

  ```sql
  select table_name from information_schema.tables
  where table_schema = 'public' order by table_name;
  ```

Skjemaet/innholdet i migrasjonene er også verifisert i CI (jobben «Database (Postgres)» i
`.github/workflows/ci.yml`) mot en ephemeral Postgres – se `supabase/README.md`.

## 6. Etter migrering: dev-seed

Først **etter** vellykket migrering kan Matvaretabellen dev-seed kjøres. Start alltid med seed-workflowens
**dry-run**. Se `docs/runbooks/seed-matvaretabellen-dev.md`.

## Kjøre lokalt (alternativ til browser)

```bash
# Dry-run (standard – kjører ingenting):
pnpm migrate:supabase:development

# Faktisk migrering mot et DEV-prosjekt (eksplisitt opt-in; aldri produksjon):
MIGRATE_DRY_RUN=false MIGRATE_ALLOW=true MIGRATE_CONFIRM_TARGET=DEV \
SUPABASE_URL="https://<ref>.supabase.co" \
SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
SUPABASE_DB_URL="postgresql://postgres:<db-password>@db.<ref>.supabase.co:5432/postgres?sslmode=require" \
  pnpm migrate:supabase:development
```

Se `.env.example`. Secrets/connection-string leses kun fra miljøet og logges aldri.

## Unngå produksjonsmigrering

- Legg secrets KUN i `development`-miljøet og pek dem på et **dev/test**-prosjekt.
- `confirm_target` må være `DEV`; `NODE_ENV=production` blokkeres av scriptet; URL som ikke ser ut som
  dev gir en advarsel.
- Ikke gjenbruk produksjons-credentials.

## Kjente caveats

- Workflowen er **ikke kjørt** ennå; ingen secrets ligger i repoet.
- Migrering er idempotent (forutsatt at migrasjonene er idempotente, slik de er nå), men kjør likevel
  alltid dry-run først.
- Det finnes **ingen** automatisk rollback. Ved feil: rett migrasjonen og kjør på nytt (idempotent), eller
  nullstill dev-databasen og migrér på nytt.
- Workflowen seeder **ingenting** og kaller **ikke** Matvaretabellen-API-et.
