# Runbook: kontrollert dev-seed av Matvaretabellen-testimporten

> **Status:** dev-seed er **forberedt, men ikke kjørt**. Live Supabase er fortsatt ikke koblet til i
> CI. Denne runbooken beskriver hvordan en repo-eier MANUELT kan seede de fem testingrediensene til et
> eget **dev/test** Supabase-prosjekt etter at Supabase-miljøet er satt opp.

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
