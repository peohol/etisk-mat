# ADR 0132: Seed hele det publiserte korpuset til databasen (steg 1 mot DB som fasit)

- Status: Akseptert
- Dato: 2026-06-29
- Relaterte: ADR 0049 (eksempeloppskrift-dev-seed – nærmeste analog: `prepare`/`seed` + guard +
  workflow), ADR 0025 (deterministisk fixture-id → UUIDv5), ADR 0070/0071 (publiserte oppskrifter
  bakes inn som bundlet JSON for web), ADR 0058/0073 (Matvaretabellen-korpuset). CLAUDE.md-prinsipp 1
  (provenance), 3 (Zod-validering før lagring), 4 (versjonerte formler – skår re-beregnes, lagres ikke).

## Kontekst

Oppskrifts- og ingrediensinnholdet finnes i dag som to «spor»: det som faktisk vises på nettsiden bor
som filer i repoet (pipeline-køen `data/pipeline/` → det innebakte `published-recipes.generated.json`
+ Matvaretabellen-snapshotet), mens Supabase har et komplett skjema (recipes/recipe_ingredients/
ingredients/evidence/scores/sources) som i praksis står tomt for dette innholdet. Databasen brukes kun
til overlegg (vurderinger, favoritter, substitusjoner, datalån, admin-/review-tilstand). Web-appen
leser IKKE oppskrifter/ingredienser live fra databasen.

Repo-eier vil rydde opp slik at alt er lagret i databasen og minner mest mulig om produksjon. Valgt
retning (repo-eier 2026-06-29): **trinnvis** – fyll databasen først (uten å endre hva brukeren ser),
og bytt deretter lesemåten slik at web henter **ferskt fra databasen**. Denne ADR-en dekker steg 1.

## Beslutning

Innfør en kontrollert, idempotent **dev-seed for HELE det publiserte korpuset** som skriver de
publiserte oppskriftene + pipeline-ingrediens-utkastene + kilde-records/snapshots til Supabase, med
Matvaretabellen-korpuset som FK-grunnlag. Speil eksempeloppskrift-seeden (ADR 0049) i sin helhet:
rene `prepare…`-funksjoner som validerer mot domeneskjemaet og remapper fixture-id-er (+ referanser)
til deterministiske UUID-er, en `seed…`-funksjon som skriver via injiserte repository-porter i
FK-trygg rekkefølge, en guardet runner (dry-run som standard; skriving krever `ALLOW_DEV_SEED=true` +
Supabase-env + ikke produksjon), et CLI-script og en manuell GitHub Actions-workflow.

Kilden til dataene er pipeline-køen på disk (`data/pipeline/recipes` + `ingredients`) – nøyaktig det
`sync-published-recipes.mjs` allerede leser for å bygge web-bundlet – så DB og bundle bygger på samme
fasit og ikke kan drifte fra hverandre. Innlesingen er injiserbar, så logikken er testbar uten disk.

### Hva som seedes

- **Matvaretabellen-korpuset** (FK-grunnlag, idempotent): 50 ingredienser + 1252 bevis + 1252
  attributt-provenance + kilde-record/snapshots (gjenbruker `seedMatvaretabellenTestImport`).
- **Kilde-records** referert av oppskriftenes snapshots (`src-wikibooks-cookbook`,
  `src-etisk-mat-egne-oppskrifter` – fra kilderegisteret via `findSourceRecord`).
- **Kilde-snapshots** (én per publisert oppskrift; provenance-kravet).
- **Ingrediens-utkast** (pipeline-kanoniseringen, status `draft`).
- **Oppskrifter** med `status: "published"` (per nå 16, 117 linjer).

### Hva som bevisst IKKE seedes

- **Oppskriftsskår** (`recipes.scores` settes til `[]`). Skår re-beregnes deterministisk fra
  underliggende data (prinsipp 4/8); lagrede skårverdier ville blitt utdaterte. Speiler
  `SupabaseRecipeRepository` og kartleggingens «slutt å lagre skårverdier i artefaktet».
- **Strukturerte steg** (`recipe_steps`, ADR 0027) – egen tabell/flyt.
- **Admin-overlegg** – ligger allerede i egne tabeller.

### Invarianter (håndhevet før skriving, så dry-run/in-memory fanger feil)

- Hver oppskrift er `published`, `isExampleData: false`, og har et kilde-snapshot som seedes.
- Hvert kilde-snapshot peker på et kilde-record som seedes.
- Hver oppskriftslinje peker på en ingrediens som faktisk finnes etter seeding (Matvaretabellen-korpus
  eller pipeline-utkast) – ellers ville den harde FK-en i Supabase feilet.
- Ingrediens-utkast er ikke `published`.

## Alternativer vurdert

- **Lese korpuset fra `apps/web/.../published-recipes.generated.json`** i stedet for pipeline-køen:
  ville innført en gal avhengighetsretning (repository → apps/web). Forkastet; pipeline-køen er den
  riktige, delte fasit.
- **Seede skår** sammen med oppskriftene: bryter med at skår re-beregnes deterministisk og ville lagt
  igjen utdaterte tall. Forkastet.
- **Slå sammen med eksempeloppskrift-seeden**: ville blandet eksempeldata (aldri published) med ekte,
  publiserte data. Forkastet for tydelighetens skyld – egen seed/kommando/workflow.

## Konsekvenser

- Databasen kan nå inneholde hele det publiserte korpuset på et dev-prosjekt, FK-validert mot det ekte
  skjemaet (verifisert mot ephemeral Postgres i `publishedCorpusSeed.pg.test.ts`).
- Steg 1 endrer ikke hva brukeren ser: web-appen leser fortsatt fra det innebakte bundlet. **Steg 2**
  (egen ADR/PR) bytter web-lesestiene til å hente oppskrifter/ingredienser live fra databasen og
  pensjonerer `published-recipes.generated.json`.
- Seeden er idempotent og guardet likt de andre dev-seedene; aldri produksjon, secrets kun fra miljø.

### Kjent gap – recipe-persistenslaget må utvides før steg 2 (Codex P2)

Seeden skriver den FULLE `Recipe`-en, men `recipes`-tabellen + `recipeRow.ts`-mapperen + RPC-ene lagrer
i dag bare et delsett: `title/slug/description/servings/steps`(flat)`/tags/status/source` og linje-
feltene `display*`/`canonical*`/`note`/`section`/`optional`/`subRecipeId`. Følgende felter som
web-visningen (`recipe-data.ts`, kort + matlagingsmodus) bruker, persisteres **ikke** ennå og må
legges til FØR steg 2, ellers vil DB-lesingen ikke speile `published-recipes.generated.json`:

- Oppskriftsnivå: `totalTimeMinutes`, `equipment`, `preparationSteps`, `cookingSteps`,
  `structuredSteps`.
- Linjenivå: `countedUnit`, `form`.

Dette er bevisst utenfor steg 1 (det er en migrasjon + RPC-endring + mapper-/test-arbeid på den delte
recipe-skrive-stien, og hører naturlig til «gjør DB til en tro visningskilde» = steg 2). Sporet i
`TODO.md` som første deloppgave i steg 2.
