# Supabase

Migrations for databasen. **Ingen tilkobling skjer fra repoet**, og ingen hemmeligheter
ligger her. Migrations kjøres manuelt mot ditt eget Supabase-prosjekt.

## Status

- Fase 8B-1: `source_records` (kilderegisteret).
- Fase 8B-2A: `source_snapshots` og `evidence_items`.
- Fase 8B-2B: `ingredients`, `ingredient_evidence` og `ingredient_aliases`, samt transaksjonelle
  RPC-funksjoner for atomisk lagring av ingrediens + bevis (`*_ingredient_with_evidence`,
  server-only).
- Fase 8B-2C-i: `recipes` og `recipe_ingredients`, med atomisk RPC
  (`*_recipe_with_ingredients`, server-only).
- Fase 8B-2C-ii-a: `provenance_runs`, `agent_steps`, `agent_outputs` + join-tabeller, med
  atomisk RPC (`*_provenance_run`, server-only).
- Fase 8B-2C-ii-b: `scores`.
- Fase 8B-2C-ii-c: `attribute_provenance` + koblingstabellene `attribute_provenance_evidence` og
  `attribute_provenance_sources`, med atomisk RPC (`insert_attribute_provenance` /
  `upsert_attribute_provenance`, server-only).
- Fase 8B-2C-ii-d: nullable `provenance_run_id`-FK på `ingredients`, `recipes` og `evidence_items`
  (ingen backfill, ikke NOT NULL); ingrediens-/oppskrift-RPC-ene oppdatert til å sette kolonnen.
- `evidence_items.value_unit`-CHECK utvidet med `g_sugar`/`g_saturated_fat` (`…210000`, speiler
  `EvidenceValueUnit`; drop + re-add av CHECK-en, ingen annen tabellendring).

Øvrige tabeller kommer senere (se `docs/architecture/database-schema.md`). Kjør migrasjonene
i tidsstemplet rekkefølge (filnavnene styrer rekkefølgen).

## Kjøre migrasjonen manuelt

Krever et Supabase-prosjekt og egne credentials (sett dem som miljøvariabler, aldri i repo —
se `.env.example`).

**Alternativ A – Supabase CLI:**

```bash
supabase link --project-ref <ditt-prosjekt-ref>
supabase db push
```

**Alternativ B – SQL-editoren i Supabase Studio:**

Lim inn innholdet i migrasjonsfilene under `migrations/` (i tidsstemplet rekkefølge) og kjør.

**Alternativ C – manuell GitHub Actions-workflow (fra nettleseren):**

`.github/workflows/migrate-supabase-development.yml` (`workflow_dispatch`, aldri automatisk) kjører
migrasjonene mot et **dev/test**-prosjekt uten lokal terminal. **Standard er dry-run** (kjører
ingenting; viser planlagte filer). Faktisk migrering krever `dry_run=false` + `allow_migrate=true` +
`confirm_target=DEV`, og secrets i et GitHub Environment `development` (`SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`, samt `SUPABASE_DB_URL` – en ekte Postgres-URI – for selve DDL-en, siden
service-role-nøkkelen ikke kan kjøre DDL via PostgREST). Stopper ved første SQL-feil og skriver Step
Summary. Workflowen er **ikke kjørt** ennå. Full fremgangsmåte:
`docs/runbooks/migrate-supabase-development.md`. Samme guards finnes lokalt via
`pnpm migrate:supabase:development` (dry-run som default).

## Integrasjonstest av migrasjonene (CI)

Jobben «Database (Postgres)» i CI (`.github/workflows/ci.yml`) kjører **alle** migrasjonene mot en
ephemeral Postgres (service-container `postgres:16`) og verifiserer resultatet. Dette fanger
SQL-feil, skjema-drift, manglende roller/extensions og feil migrasjonsrekkefølge automatisk –
uten et ekte Supabase-prosjekt og uten secrets.

Harness ligger i `test/`:

- `prepare.sql` – lager rollene migrasjonene refererer (`service_role`, samt `anon`/`authenticated`
  for å verifisere at de IKKE har EXECUTE) og slår på `pgcrypto` (for `gen_random_uuid()`).
- `run-migrations.sh` – kjører `prepare.sql`, deretter alle `migrations/*.sql` i sortert
  rekkefølge med `psql -v ON_ERROR_STOP=1`, og til slutt `verify.sql`.
- `verify.sql` – sjekker at sentrale tabeller finnes og har RLS aktivert, at sentrale
  RPC-/hjelpefunksjoner finnes, at `service_role` har EXECUTE, og at `anon`/`authenticated` IKKE har det.

Kjøre lokalt (wegwerf-database, ingen secrets):

```bash
docker run --rm -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=etisk_mat_test -p 5432:5432 -d postgres:16
PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres PGDATABASE=etisk_mat_test \
  bash supabase/test/run-migrations.sh
```

## Integrasjonstest av Matvaretabellen-importen (CI)

Samme jobb kjører deretter Postgres-testene (`*.pg.test.ts`, i en egen database). De skriver bl.a. den kontrollerte Matvaretabellen-testimporten gjennom de EKTE
Supabase-repository-klassene mot samme type ephemeral Postgres, via tynne `pg`-backede stores som kaller
de SAMME RPC-funksjonene og tabellene (se `packages/repository/src/testing/` og ADR 0025). Jobben kjører når endringene kan påvirke
databasen, persistens eller import (ADR 20261212-d125). Tilkobling som
`postgres`-superbruker speiler service-role (`BYPASSRLS`) server-side, så det trengs **ingen** PostgREST,
JWT eller secrets. Testen kjører selv migrasjonene først. Den er gated på `DATABASE_URL`, så `pnpm test`
(uten DB) hopper den over.

Kjøre lokalt (wegwerf-database):

```bash
docker run --rm -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=etisk_mat_test -p 5432:5432 -d postgres:16
DATABASE_URL=postgres://postgres:postgres@localhost:5432/etisk_mat_test pnpm test:supabase-import
```

## Kontrollert dev-seed (manuell, opt-in – ikke i CI)

`pnpm seed:matvaretabellen:test` kan seede de 5 Matvaretabellen-testingrediensene til et eget Supabase
**dev/test**-prosjekt gjennom repository-laget. **Standard er dry-run** (skriver ingenting). Faktisk
skriving krever eksplisitt opt-in (`ALLOW_DEV_SEED=true` + `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`,
og `NODE_ENV !== production`). Dette kjøres **aldri** i CI og **aldri** mot produksjon. Full
fremgangsmåte, barrierer og kontroll av resultatet: `docs/runbooks/seed-matvaretabellen-dev.md`.

Det samme kan kjøres **fra nettleseren** via den manuelle workflowen
`.github/workflows/seed-matvaretabellen-dev.yml` (`workflow_dispatch`, aldri automatisk; dry-run som
default; skriving krever `dry_run=false` + `allow_write=true` + `confirm_target=DEV` og secrets i et
GitHub Environment `development`). Workflowen er **ikke kjørt** ennå.

## Sikkerhet

- Tabellen har RLS aktivert uten policyer ⇒ kun **service-role** (server-side) har tilgang.
- Service-role-nøkkelen skal kun brukes server-side i repository-laget, aldri i klientkode.
- RPC-funksjonene (`*_ingredient_with_evidence`, `*_recipe_with_ingredients`, `*_provenance_run`,
  `*_attribute_provenance`) er server-only: `EXECUTE` er trukket fra `PUBLIC` (verken anon eller
  authenticated kan kalle dem) og gitt eksplisitt til `service_role`. De skal kun kalles
  server-side via repository-laget.
<!-- kontrolltest -->
