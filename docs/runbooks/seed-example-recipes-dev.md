# Runbook: kontrollert dev-seed av eksempeloppskriftene

> **Formål:** Brukervurderinger (`user_ratings`) og favoritter er knyttet til `recipes`-tabellen
> (fremmednøkkel). Eksempeloppskriftene web-appen viser må derfor finnes som rader i databasen før
> innloggede brukere kan vurdere/favorisere dem. Denne runbooken beskriver hvordan repo-eier
> MANUELT seeder dem til **dev/test**-Supabase-prosjektet – fra lokal terminal eller **GitHub
> Actions i nettleseren**. Standard er dry-run; skriving krever eksplisitt opt-in.

## Hva seeden skriver

Alt er **eksempeldata** (`isExampleData: true`) eller kontrollert testdata – **ingenting
publiseres**:

| Del | Innhold |
| --- | --- |
| Matvaretabellen-testimporten | Kjøres FØRST (idempotent): 1 `SourceRecord`, 5 `source_snapshots`, 1 `ProvenanceRun`, 5 ingredienser (`ing-mvt-*`), 45 `EvidenceItem`, 45 `AttributeProvenance`. Oppskriftslinjene refererer disse ingrediensene. |
| Kilde-snapshots | 3 (én per oppskriftskilde, `manual_entry`-demodata – provenance-kravet). |
| Eksempelingredienser | 1: `ing-egg` (den eneste uten Matvaretabellen-motpart). |
| Oppskrifter | 3: «Eggerøre med revet gulrot», «Rød linsegryte med gulrot», «Rød linsegryte med tofu og gulrot» (+ 10 `recipe_ingredients`-linjer). |

Dataene kommer fra `@etisk-mat/example-data` – **samme** validerte domeneobjekter som web-appen
viser, så DB og app kan ikke drifte fra hverandre.

**Ingrediens-identitet:** `ingredients.slug` er unik i databasen, og eksempelingrediensene deler
bevisst slug (`gulrot`, `rapsolje`, …) med de importerte Matvaretabellen-ingrediensene – slik lander
ingredienslenker fra oppskriftene på de live ingredienssidene. Oppskriftslinjer med en
Matvaretabellen-motpart seedes derfor MOT den importerte ingrediensen (se
`exampleIngredientIdToMatvaretabellenId` i `@etisk-mat/example-data`); kun `egg` seedes som egen
eksempelrad.

## ID-er: deterministisk UUIDv5

Fixture-id-ene (`recipe-eggerore-gulrot`, `ing-egg`, …) remappes til **deterministiske UUID-er**
(UUIDv5 med samme faste namespace som Matvaretabellen-seeden, se
`packages/repository/src/import/idMapping.ts`). Det gir:

- **Idempotens:** re-kjøring oppdaterer de samme radene (`updated`, ikke duplikater).
- **Kryssreferanser:** demo-oppskriftens `ing-mvt-*`-linjer treffer nøyaktig radene
  Matvaretabellen-seeden skriver.
- **Oppslag uten DB:** app-laget kan beregne lagrings-id-en for en fixture-id med
  `createFixtureIdToUuidMapper()` (eksportert fra `@etisk-mat/repository`) – brukes når
  vurderinger/favoritter skal kobles til seedede oppskrifter.

## Forutsetninger

- Et **eget dev/test** Supabase-prosjekt (ALDRI produksjon).
- Migrasjonene i `supabase/migrations/` er kjørt mot prosjektet (se
  `docs/runbooks/migrate-supabase-development.md`).
- En **service-role-nøkkel** for prosjektet (server-side; omgår RLS).
- Node 22 + `pnpm install`.

## Miljøvariabler

Samme barrierer som Matvaretabellen-seeden (`evaluateDevSeedGuard`):

| Variabel | Påkrevd for skriving | Beskrivelse |
| --- | --- | --- |
| `SUPABASE_URL` (eller `NEXT_PUBLIC_SUPABASE_URL`) | ja | Dev-prosjektets URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | ja | Service-role-nøkkel. **Logges aldri**; les kun fra miljø. |
| `ALLOW_DEV_SEED` | ja (`"true"`) | Eksplisitt opt-in for å SKRIVE. Uten denne: dry-run. |
| `NODE_ENV` | – | Må **ikke** være `production` (ellers blokkeres skriving). |
| `SEED_DRY_RUN` | – | `"true"` tvinger dry-run selv med opt-in. |

## Kjøre dry-run (standard – skriver ingenting)

```bash
pnpm seed:example-recipes
```

Skriver ut planen (antall rader per entitet for både Matvaretabellen-delen og eksempeldelen),
invariantene og hvorfor den er i dry-run. Gjør **ingen** nettverkskall og **ingen** skriving.

## Kjøre faktisk seed (eksplisitt opt-in mot et DEV-prosjekt)

```bash
SUPABASE_URL="https://<ditt-dev-prosjekt>.supabase.co" \
SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
ALLOW_DEV_SEED=true \
  pnpm seed:example-recipes
```

Seeder i FK-trygg rekkefølge: Matvaretabellen-importen → kilde-snapshots → eksempelingredienser →
oppskrifter, og skriver ut resultat per fase (`created/updated/skipped`).

## Kjøring fra GitHub Actions (browser – uten lokal terminal)

Workflowen `.github/workflows/seed-example-recipes-dev.yml` kjører **kun manuelt**
(`workflow_dispatch`) og bruker `development`-miljøets secrets (samme som Matvaretabellen-seeden og
migrasjonene – allerede satt opp).

### Dry-run fra browser (skriver ingenting)

1. Actions → **«Eksempeloppskrifter dev-seed (manuell)»** → **Run workflow**.
2. La `dry_run` stå på `true`. Skriv `DEV` i `confirm_target` (feltet er påkrevd).
3. Kjør. Workflowen kjører preflight (lint/typecheck/test) og seed-scriptet i dry-run, og skriver en
   **Step Summary** med plan og status.

### Faktisk seed fra browser (eksplisitt opt-in mot DEV)

1. Run workflow med `dry_run` = **false**, `allow_write` = **true**, `confirm_target` = **DEV**.
2. Skriving skjer KUN når alle tre er satt som over OG scriptets egne barrierer passerer.

## Kontrollere resultatet

I Supabase Studio (dev) etter skriving: forvent **3** `recipes` (`is_example_data=true`, status
`draft`), **10** `recipe_ingredients`, **6** `ingredients` totalt (5 Matvaretabellen + egg),
**8** `source_snapshots` (3 + 5). Ingen oppskrift skal være `published`.

## Re-kjøring / idempotens

Seeden bruker `upsert` med deterministiske UUID-er, så en ny kjøring oppdaterer de samme radene
(`updated`, ikke `created`) og dupliserer ikke. Verifisert mot ephemeral Postgres i
`exampleRecipesSeed.pg.test.ts` (CI-jobben «Database (Postgres)»).

NB: `upsert_recipe_with_ingredients` erstatter oppskriftslinjene (delete + insert i samme
transaksjon). `user_ratings`/`favorites` peker på `recipes.id` og berøres ikke av re-seed – kun
hvis en oppskrift **slettes** (ON DELETE CASCADE fjerner da stemmene).

## Rulle tilbake / tømme testdata

Ingen dedikert «unseed»-kommando (bevisst). Slett radene manuelt i Supabase Studio (slett
`recipes`-radene; linjer/steg/vurderinger følger via cascade), eller nullstill dev-databasen og
kjør migrasjonene på nytt.

## Kjente caveats

- Kun de **3 eksempeloppskriftene** – ingen ekte oppskriftsimport, ingen publisering.
- `preparationSteps`/`cookingSteps` persisteres ikke separat (kun den flate `steps`-listen +
  `recipe_ingredients`); web-appen viser fortsatt de rike stegene fra koden. Strukturerte steg har
  egen tabell (`recipe_steps`, ADR 0027) og seedes ikke her.
- Service-role-nøkkelen er sensitiv: kun server-side, aldri i repo/klient, logges aldri.
