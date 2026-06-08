# Runbook: kontrollert dev-seed av Matvaretabellen-testimporten

> **Status:** dev-seed er **forberedt, men ikke kjørt**. Live Supabase er fortsatt ikke koblet til i
> CI. Denne runbooken beskriver hvordan en repo-eier MANUELT kan seede de fem testingrediensene til et
> eget **dev/test** Supabase-prosjekt – enten fra lokal terminal eller fra **GitHub Actions i
> nettleseren** (manuell `workflow_dispatch`, se «Kjøring fra GitHub Actions» under). Begge krever
> eksplisitt opt-in for å skrive; standard er dry-run.

## Formål

Skrive den allerede kontrollerte Matvaretabellen-testimporten (5 ingredienser, 45 `EvidenceItem`,
45 `AttributeProvenance`, 1 `ProvenanceRun`, 5 `source_snapshots`, 1 `SourceRecord`) til et Supabase
**dev/test**-prosjekt, gjennom de eksisterende Supabase-repositoryene – for å verifisere hele flyten
mot ekte Supabase/PostgREST. Dette er **ikke** en fullimport og **ikke** produksjon.

## Forutsetninger

- Et **eget dev/test** Supabase-prosjekt (ALDRI produksjon).
- Migrasjonene i `supabase/migrations/` er kjørt mot prosjektet (se `supabase/README.md`).
- En **service-role-nøkkel** for prosjektet (server-side; omgår RLS).
- Node 22 + `pnpm install`.

## Hvorfor kun dev/test

- Service-role omgår RLS og kan skrive hva som helst – skal aldri peke på produksjon.
- Importen er testdata (`status: needs_review`, `isExampleData: false`, **aldri** `published`), ment
  for å validere flyten, ikke for å vises til sluttbrukere.
- ID-ene remappes til deterministiske UUID-er (fixture-id → UUIDv5), så en re-kjøring oppdaterer de
  samme radene (idempotent) – trygt i et dev-prosjekt, men ikke noe du vil blande inn i ekte data.

## Miljøvariabler

| Variabel | Påkrevd for skriving | Beskrivelse |
| --- | --- | --- |
| `SUPABASE_URL` (eller `NEXT_PUBLIC_SUPABASE_URL`) | ja | Dev-prosjektets URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | ja | Service-role-nøkkel. **Logges aldri**; les kun fra miljø. |
| `ALLOW_DEV_SEED` | ja (`"true"`) | Eksplisitt opt-in for å SKRIVE. Uten denne: dry-run. |
| `NODE_ENV` | – | Må **ikke** være `production` (ellers blokkeres skriving). |
| `SEED_DRY_RUN` | – | `"true"` tvinger dry-run selv med opt-in. |

Se `.env.example`. Legg ALDRI ekte nøkler i repoet – bruk `.env` (gitignored) eller miljøet.

## Kjøre dry-run (standard – skriver ingenting)

```bash
pnpm seed:matvaretabellen:test
```

Skriver ut planen (antall rader per entitet), invariantene (needs_review, ikke published, kilde) og
hvorfor den er i dry-run. Gjør **ingen** nettverkskall og **ingen** skriving. Du kan også tvinge
dry-run selv med opt-in:

```bash
ALLOW_DEV_SEED=true pnpm seed:matvaretabellen:test --dry-run
```

## Kjøre faktisk seed (eksplisitt opt-in mot et DEV-prosjekt)

```bash
SUPABASE_URL="https://<ditt-dev-prosjekt>.supabase.co" \
SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
ALLOW_DEV_SEED=true \
  pnpm seed:matvaretabellen:test
```

Kommandoen skriver KUN hvis **alle** barrierene er oppfylt (se under). Den seeder i
avhengighetstrygg rekkefølge: `SourceRecord` → `source_snapshots` → `ProvenanceRun` → `EvidenceItem`
→ `Ingredient` → `AttributeProvenance`, og skriver ut et resultat per fase
(`created/updated/skipped`) + caveats/errors.

### Sikkerhetsbarrierer (skriving nektes hvis en feiler)

- `ALLOW_DEV_SEED` er ikke nøyaktig `"true"` → dry-run.
- `NODE_ENV=production` → blokkert.
- `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` mangler → blokkert.
- Matvaretabellen-`SourceRecord` er ikke `approved` + `full` + `nutrition` → blokkert.
- `SEED_DRY_RUN=true` eller `--dry-run` → dry-run.

Hvis URL-en ikke åpenbart ser ut som dev/test, vises en **advarsel** (ikke en blokkering) – kontrollér
manuelt at du ikke peker på produksjon. Hosten logges, men nøkkelen logges aldri.

## Kjøring fra GitHub Actions (browser – uten lokal terminal)

Workflowen `.github/workflows/seed-matvaretabellen-dev.yml` lar deg kjøre dev-seeden fra GitHub i
nettleseren. Den kjører **kun manuelt** (`workflow_dispatch`) – **aldri** på push/pull_request og
**aldri** automatisk. Standard er dry-run.

### Engangsoppsett (repo-eier)

1. **Opprett et GitHub Environment** kalt `development` (Settings → Environments → New environment).
   Vurder å legge på *Required reviewers* for ekstra kontroll før skriving.
2. **Legg secrets i miljøet** `development` (Settings → Environments → development → Secrets):
   - `SUPABASE_URL` – URL-en til ditt **dev/test**-prosjekt (ALDRI produksjon).
   - `SUPABASE_SERVICE_ROLE_KEY` – service-role-nøkkel for dev-prosjektet.
   Secrets logges aldri av workflowen/scriptet.

### Kjøre dry-run fra browser (skriver ingenting)

1. Actions → **«Matvaretabellen dev-seed (manuell)»** → **Run workflow**.
2. La `dry_run` stå på `true`. Skriv `DEV` i `confirm_target` (feltet er påkrevd).
3. Kjør. Workflowen kjører preflight (lint/typecheck/test) og seed-scriptet i dry-run, og skriver en
   **Step Summary** med plan og status. Ingenting skrives til Supabase.

### Kjøre faktisk seed fra browser (eksplisitt opt-in mot DEV)

1. Run workflow med:
   - `dry_run` = **false**
   - `allow_write` = **true**
   - `confirm_target` = **DEV**
2. Workflowen tillater skriving KUN når alle tre er satt som over. Den setter da `ALLOW_DEV_SEED=true`
   og `SEED_DRY_RUN=false`, og seed-scriptets egne barrierer (Supabase-env til stede, kilden
   approved/full/nutrition, ikke `production`) må også passere – ellers blokkeres skrivingen.

Hvis `dry_run=false` + `allow_write=true`, men `confirm_target` ikke er `DEV`, **stopper** workflowen
med en feil før skriving. Alt annet (inkl. default) kjører som dry-run.

### Tolke Step Summary

Step Summary (øverst på workflow-kjøringen) viser: **modus** (dry-run/write), **mål: dev/test**,
plan-tellinger (SourceRecord/SourceSnapshot/ProvenanceRun/Ingredient/EvidenceItem/AttributeProvenance),
og ved skriving en **per-fase-tabell** (`created/updated/skipped`) + ev. caveats/feil. Den minner om at
dette kun gjelder **5 testingredienser** og at ingenting publiseres. Hele datasettet og secrets logges
aldri.

### Unngå produksjonsseed

- Legg secrets KUN i `development`-miljøet og pek dem på et **dev/test**-prosjekt.
- `confirm_target` må være `DEV`; `NODE_ENV=production` blokkeres av scriptet; URL som ikke ser ut som
  dev gir en advarsel i loggen.
- Ikke gjenbruk produksjons-service-role-nøkkelen.

## Kontrollere resultatet

- Script-utskriften viser `created/updated/skipped` per entitet og `wrote=true/false`.
- I Supabase Studio (dev): forvent **1** `provenance_runs` (`run_type=source_import`,
  `status=succeeded`), **5** `ingredients` (`status=needs_review`, `is_example_data=false`,
  `provenance_run_id` satt), **45** `evidence_items`, **45** `attribute_provenance`, **5**
  `source_snapshots`, **1** `source_records` (Matvaretabellen, approved/full/nutrition).
- Ingen ingrediens skal være `published`.

## Re-kjøring / idempotens

Seeden bruker `upsert` med deterministiske UUID-er, så en **ny kjøring oppdaterer de samme radene**
(`updated`, ikke `created`) og dupliserer ikke. Antall rader skal være uendret etter andre kjøring.
Dette er verifisert mot ephemeral Postgres i `matvaretabellen.pg.test.ts` (ADR 0025).

## Rulle tilbake / tømme testdata

Det finnes **ingen** dedikert produksjons-«unseed»-kommando (bevisst – dette er kun dev-data). For å
fjerne testdataene fra et dev-prosjekt:

- Slett radene manuelt i Supabase Studio / via SQL (slett i omvendt rekkefølge, eller bruk
  `on delete cascade` på `provenance_runs`/`ingredients` for koblingsrader).
- Eller nullstill dev-databasen og kjør migrasjonene på nytt.

Repository-laget har en `delete(id)` per entitet, men ingen bulk-sletting (`clear()` er bevisst ikke
støttet for Supabase-repositoryene).

## Kjente caveats

- Kun **5** testingredienser (ingen fullimport).
- **Ingen** Matvaretabellen-API-kall (kun den lokale snapshot-fixturen).
- **Ingen** publisering (`needs_review`), **ikke** produksjonsdata.
- Live Supabase er ikke koblet i CI; dette er en manuell, opt-in dev-operasjon.
- Service-role-nøkkelen er sensitiv: kun server-side, aldri i repo/klient, logges aldri.
