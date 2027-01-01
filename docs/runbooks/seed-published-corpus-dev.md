# Runbook: kontrollert dev-seed av det publiserte korpuset

> **Formål:** I dag bor de publiserte oppskriftene som filer i pipeline-køen (`data/pipeline/`) og
> bakes inn i web-bundlet (`published-recipes.generated.json`); Supabase har skjemaet, men selve
> radene mangler. Denne seeden skriver HELE det publiserte korpuset til **dev/test**-Supabase, slik
> at databasen blir fasit. Dette er **steg 1** i overgangen mot at web leser oppskrifter/ingredienser
> live fra databasen (ADR 0133). Standard er dry-run; skriving krever eksplisitt opt-in.

## Hva seeden skriver

Dette er **ekte, publiserte data** (`status: "published"`, `isExampleData: false`) – ikke
eksempeldata. Radene speiler nøyaktig det web-bundlet allerede viser (samme validerte
domeneobjekter fra pipeline-køen), så DB og app ikke kan drifte fra hverandre.

| Del | Innhold |
| --- | --- |
| Matvaretabellen-korpuset | Kjøres FØRST (idempotent, FK-grunnlag): 1 `SourceRecord`, 50 `source_snapshots`, 1 `ProvenanceRun`, 50 ingredienser (`ing-mvt-*`), 1252 `EvidenceItem`, 1252 `AttributeProvenance`. Oppskriftenes `ing-mvt-*`-linjer refererer disse. |
| Kilde-records | 2 (`src-wikibooks-cookbook`, `src-etisk-mat-egne-oppskrifter` – fra kilderegisteret, FK-mål for snapshotene). |
| Kilde-snapshots | 16 (én per publisert oppskrift; provenance-kravet). |
| Ingrediens-utkast | 5 (pipeline-kanoniseringen: `ing-limesaft`, `ing-kajennepepper`, `ing-kjernemelk`, `ing-pico-de-gallo`, `ing-vaniljeekstrakt` – status `draft`). |
| Oppskrifter | Kun oppskrifter på **live-katalog-allowlisten** (`data/pipeline/live-catalog-allowlist.json`, ADR 0157). Tom liste → 0 oppskrifter projiseres. |

Kjør dry-run for de gjeldende, nøyaktige tallene (de vokser når allowlisten fylles).

## Live-katalog-allowlist (ADR 0157)

Seeden projiserer **kun** oppskrifter oppført i `data/pipeline/live-catalog-allowlist.json`. Den
committede pipeline-køen er permanent (test-fixtures + kilde + provenans), så denne listen – ikke
køen – bestemmer hva som faktisk er live. Pipelinen legger selv til en oppskrift her når den
publiseres (automatisk publiseringssteg eller admins review-godkjenning), så den normale flyten
(import → review → publiser) når live uten manuelle steg. Mangler/tom liste er **fail-closed**: da
projiseres ingen oppskrifter (aldri «alle»), slik at gamle spøkelses-oppskrifter i køen ikke kan
gjenoppstå ved en seed-kjøring.

Listen er **autoritativ**: fjernes en id fra listen (eller kjøres seeden mot en database som alt har
oppskrifter, uten forutgående reset), **sletter** seeden de oppskriftene fra databasen som ikke lenger
står på listen. Slik gjelder «kun godkjente er live» uansett databasens utgangstilstand, ikke bare rett
etter en nullstilling.

## Oppskrifter med åpne datahull hoppes over (ADR 0190, #742)

En oppskrift på allowlisten skrives bare når den er publiseringsklar, målt med samme regel og data som «Gjør
synlig». Mangler den data, eller bruker den en oppskrift som gjør det, hoppes den over, og loggen og Step Summary
sier hvorfor. Hull som er godkjent som «ikke aktuelt», stopper ikke. Er oppskriften alt synlig, blir versjonen som
vises, stående.

Målingen leser avklaringer, lån og priser fra databasen, også i dry-run. Uten nøklene måles hullene bare mot filene
i repoet, og nesten alt ser da ut til å mangle data. Kan databasen ikke leses i en ekte kjøring, hoppes
oppskriftene over i stedet for å vises.

**Nullstilling:** `reset-and-seed-dev-corpus.yml` tømmer katalogen før seeden kjører. Da finnes det ingen synlig
versjon å beholde, og oppskriftene med åpne hull blir borte til hullene er fylt. Se lista i en dry-run først.

## Hva seeden IKKE skriver (bevisst)

- **Oppskriftsskår** persisteres ikke (`recipes.scores` settes til `[]`). Skårene re-beregnes
  deterministisk fra underliggende data; lagrede skårverdier ville blitt utdaterte (jf.
  `SupabaseRecipeRepository` og kartleggingen).
- **Strukturerte steg** (`recipe_steps`, ADR 0027) seedes ikke her – de har egen tabell/flyt.
- **Admin-overlegg** (substitusjoner, datalån, brukervurderinger) ligger allerede i egne tabeller og
  berøres ikke.

## ID-er: deterministisk UUIDv5

Fixture-id-ene (`recipe-eggerore`, `ing-mvt-egg`, `ing-limesaft`, …) remappes til **deterministiske
UUID-er** (UUIDv5 med samme faste namespace som de andre dev-seedene, se
`packages/repository/src/import/idMapping.ts`). Det gir idempotens (re-kjøring oppdaterer samme
rader), korrekte kryssreferanser (linjer treffer nøyaktig de seedede ingrediensradene), og oppslag
uten DB (app-laget kan beregne lagrings-id-en med `createFixtureIdToUuidMapper()`).

**`recipes.external_id` (ADR 0144):** seeden skriver i tillegg den OPPRINNELIGE fixture-id-en
(`recipe-eggerore`) til kolonnen `recipes.external_id`. Web-lese-broen (`recipe-id-bridge.ts`) leser den
direkte i stedet for å gjette `recipe-${slug}`. Kjør en **re-seed** etter at migrasjonen
`20260630150000_recipes_external_id.sql` er kjørt, så eksisterende rader får `external_id` (idempotent
upsert oppdaterer samme rader).

## Forutsetninger

- Et **eget dev/test** Supabase-prosjekt (ALDRI produksjon).
- Migrasjonene i `supabase/migrations/` er kjørt mot prosjektet (se
  `docs/runbooks/migrate-supabase-development.md`).
- En **service-role-nøkkel** for prosjektet (server-side; omgår RLS).
- Node 22 + `pnpm install`.

## Miljøvariabler

Samme barrierer som de andre dev-seedene (`evaluateDevSeedGuard`):

| Variabel | Påkrevd for skriving | Beskrivelse |
| --- | --- | --- |
| `SUPABASE_URL` (eller `NEXT_PUBLIC_SUPABASE_URL`) | ja | Dev-prosjektets URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | ja | Service-role-nøkkel. **Logges aldri**; les kun fra miljø. |
| `ALLOW_DEV_SEED` | ja (`"true"`) | Eksplisitt opt-in for å SKRIVE. Uten denne: dry-run. |
| `NODE_ENV` | – | Må **ikke** være `production` (ellers blokkeres skriving). |
| `SEED_DRY_RUN` | – | `"true"` tvinger dry-run selv med opt-in. |

## Kjøre dry-run (standard – skriver ingenting)

```bash
pnpm seed:published-corpus
```

Skriver ut planen (antall rader per entitet for både Matvaretabellen-delen og korpus-delen),
invariantene og hvorfor den er i dry-run. Gjør **ingen** nettverkskall og **ingen** skriving.

## Kjøre faktisk seed (eksplisitt opt-in mot et DEV-prosjekt)

```bash
SUPABASE_URL="https://<ditt-dev-prosjekt>.supabase.co" \
SUPABASE_SERVICE_ROLE_KEY="<service-role-key>" \
ALLOW_DEV_SEED=true \
  pnpm seed:published-corpus
```

Seeder i FK-trygg rekkefølge: Matvaretabellen-importen → kilde-records → kilde-snapshots →
ingrediens-utkast → oppskrifter, og skriver ut resultat per fase (`created/updated/skipped`).

## Kjøring fra GitHub Actions (browser – uten lokal terminal)

Workflowen `.github/workflows/seed-published-corpus-dev.yml` kjører **kun manuelt**
(`workflow_dispatch`) og bruker `development`-miljøets secrets (samme som de andre seedene/
migrasjonene – allerede satt opp).

1. **Dry-run:** Actions → **«Publisert korpus dev-seed (manuell)»** → **Run workflow**. La `dry_run`
   stå på `true`, skriv `DEV` i `confirm_target`. Workflowen kjører preflight (lint/typecheck/test) +
   seed i dry-run og skriver en **Step Summary** med plan og status.
2. **Faktisk seed:** Run workflow med `dry_run` = **false**, `allow_write` = **true**,
   `confirm_target` = **DEV**. Skriving skjer KUN når alle tre er satt OG scriptets egne barrierer
   passerer.

## Kontrollere resultatet

I Supabase Studio (dev) etter skriving: forvent **16** `recipes` (`is_example_data=false`, status
`published`), **117** `recipe_ingredients`, **55** `ingredients` totalt (50 Matvaretabellen + 5
utkast), **66** `source_snapshots` (50 + 16), **3** `source_records` (1 + 2). (Tall per gjeldende
korpus – kjør dry-run for de nøyaktige.)

## Re-kjøring / idempotens

Seeden bruker `upsert` med deterministiske UUID-er, så en ny kjøring oppdaterer de samme radene
(`updated`, ikke `created`) og dupliserer ikke. Verifisert mot ephemeral Postgres i
`publishedCorpusSeed.pg.test.ts` (CI-jobben «Database (Postgres)»).

NB: `upsert_recipe_with_ingredients` erstatter oppskriftslinjene (delete + insert i samme
transaksjon). `user_ratings`/`favorites`/substitusjoner peker på `recipes.id` og berøres ikke av
re-seed – kun hvis en oppskrift **slettes** (ON DELETE CASCADE fjerner da koblede rader).

## Rulle tilbake / tømme testdata

Ingen dedikert «unseed»-kommando (bevisst). Slett radene manuelt i Supabase Studio, eller nullstill
dev-databasen og kjør migrasjonene på nytt.

## Kjente caveats

- Skår + strukturerte steg seedes ikke (se «Hva seeden IKKE skriver»).
- **Recipe-persistenslaget lagrer i dag bare et delsett av feltene.** Seeden sender den fulle
  oppskriften, men `recipes`-tabellen/`recipeRow.ts`/RPC-ene dropper `totalTimeMinutes`, `equipment`,
  `preparationSteps`, `cookingSteps`, `structuredSteps` (oppskriftsnivå) og `countedUnit`/`form`
  (linjenivå). Disse må legges til FØR steg 2 (live DB-lesing), ellers speiler ikke databasen det
  innebakte bundlet. Sporet i `TODO.md` (ADR 0133).
- Web-appen viser fortsatt oppskrifter fra det innebakte bundlet inntil steg 2 (live-lesing fra DB)
  er på plass – seeden alene endrer ikke hva brukeren ser.
- Service-role-nøkkelen er sensitiv: kun server-side, aldri i repo/klient, logges aldri.
