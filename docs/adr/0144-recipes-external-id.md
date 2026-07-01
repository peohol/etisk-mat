# ADR 0144: `recipes.external_id` som varig erstatning for fixture-id-broens gjetting

- Status: Akseptert
- Dato: 2026-06-30
- Relaterte: ADR 0141 (web leser publiserte oppskrifter live – id-broen), ADR 0142 (sekundærflatene
  live), ADR 0143 (oppskrifts-bundlet pensjonert), ADR 0133 (seed publisert korpus til DB), ADR
  0025/0049 (deterministisk fixture-id → UUIDv5 i dev-seeds), ADR 0132 (admin-overlegg nøklet på
  fixture-id), ADR 0136 (persistér oppskriftenes visningsfelter). CLAUDE.md-prinsipp 1 (provenance),
  3 (Zod-validering).

## Kontekst

Etter ADR 0141–0143 leser web de publiserte oppskriftene LIVE fra Supabase. Web nøkler ALLE overlegg
(admin-overlegg, substitusjoner, live-vurderinger) på oppskriftens **fixture-id** (f.eks.
`recipe-eggerore`), mens databasen lagrer en deterministisk **UUIDv5** (ADR 0025/0049) som PK + `slug`.
Lese-stien gjenoppretter fixture-id-ene i en bro (`apps/web/src/lib/supabase/recipe-id-bridge.ts`):

- **Ingrediens-halvdelen** inverterer den deterministiske `createFixtureIdToUuidMapper` over korpuset +
  utkast-id-ene (robust, ingen unntak).
- **Oppskrifts-halvdelen** GJETTET fixture-id-en som `recipe-${slug}`, med et lite unntakskart
  (`RECIPE_FIXTURE_ID_OVERRIDES`, 3 eldre oppskrifter der slug-en ble forfinet etter at fixture-id-en
  var satt), verifisert mot den lagrede UUID-en.

ADR 0141/0142/0143 utsatte BEVISST å lagre fixture-id-en i databasen fordi det er write-path-arbeid.
Gjettingen er skjør: hver nye publiserte oppskrift der fixture-id ≠ `recipe-${slug}` krever en ny
unntakskart-oppføring, og kunnskapen om mappingen er duplisert web-side i stedet for å bo i kilden
(seeden). Denne ADR-en gjør DB **selvbeskrivende** og fjerner gjettingen fra normalstien.

## Beslutning

### 1. Ny kolonne `recipes.external_id` (nullable + unik partial index)

Migrasjon `20260630150000_recipes_external_id.sql`:

```sql
alter table recipes add column if not exists external_id text;
create unique index if not exists recipes_external_id_key
  on recipes (external_id) where external_id is not null;
```

NULLABLE fordi ikke alle oppskriftsrader har en kjent fixture-id (en needs_review-rad som lagres uten
seeding kan mangle den). UNIK NÅR SATT så fixture-id-en forblir en entydig identitet. `where external_id
is not null` tillater flere NULL-rader samtidig som non-null er unik. De transaksjonelle RPC-ene
(`insert_/upsert_recipe_with_ingredients`) utvides med `external_id` (`create or replace`, additivt –
`recipe->>'external_id'` blir NULL når kallere ikke sender feltet).

### 2. Domenet bærer `Recipe.externalId` (valgfri) som identitetskanal

`Recipe`-skjemaet får et valgfritt `externalId: Id.optional()`. Det er kanalen fixture-id-en flyter
gjennom: seeden setter den, `toRecipeRow`/`fromRecipeRow` mapper den til/fra kolonnen, og live-lesingen
(`SupabaseRecipeRepository.list()` → `Recipe[]`) leverer den til broen. Domenets `id` er fortsatt
UUID-en ved persistering (uendret round-trip, ADR 0141s avviste alternativ holder); `externalId` er en
additiv, rent beskrivende attributt og UUID-policyen håndheves IKKE på den (det er en fixture-id).

### 3. Write-path: seeden skriver den opprinnelige fixture-id-en

`preparePublishedCorpusSeed` (ADR 0133) har BÅDE fixture-id-en (`recipe.id` før remapping) og den
remappede UUID-en (`mapId(recipe.id)`). Den setter nå `externalId: recipe.id` før `id` remappes, så
hver publisert rad får `external_id = original fixture-id`. Idempotent upsert betyr at en re-seed av DEV
fyller `external_id` på eksisterende rader uten duplisering.

### 4. Read-path: broen leser `external_id` direkte, med slug-gjetting som fallback

`bridgeDbRecipes` velger kandidat-fixture-id som `recipe.externalId ?? recipeFixtureIdForSlug(slug)`.
Verifiseringen mot den lagrede UUID-en (`mapFixtureToUuid(candidate) === recipe.id`) er UENDRET, så
broen aldri stille bommer. Den robuste ingrediens-id-inversjonen er uendret.

`RECIPE_FIXTURE_ID_OVERRIDES` + `recipeFixtureIdForSlug` BEHOLDES, men nedgradert til en ren
FALLBACK-sti for rader uten `external_id` (degradering – f.eks. en manuelt innsatt rad). De er ikke
overflødige: uten dem ville fallback-stien brokeret de tre eldre oppskriftene feil. Normalstien (alle
seedede publiserte rader) bruker `external_id` og rører dem aldri.

### 5. `ingredients.external_id` – IKKE innført (bevisst)

Ingrediens-broen inverterer allerede `createFixtureIdToUuidMapper` over hele Matvaretabellen-korpuset +
utkast-id-ene robust og uten unntak. Den hadde ingen tilsvarende gjetting å fjerne, så en
`ingredients.external_id`-kolonne ville bare vært en redundant duplisering av en mapping som allerede
er deterministisk og fullstendig. Utelatt.

### Vurderte alternativer

- **Fortsette å utsette (ADR 0143s valg).** Den verifiserte broen dekker korpuset trygt I DAG, men
  gjettingen + unntakskartet er en voksende vedlikeholdsbyrde og web-side duplisering av seedens
  kunnskap. Write-path-arbeidet er lite og avgrenset, så vi gjør det nå.
- **Slankt id-manifest committet i web.** Fortsatt en generert fil å vedlikeholde; en DB-kolonne er den
  selvbeskrivende kilden.
- **La mapperen returnere fixture-id i stedet for UUID.** Ville brutt skrive-round-trippet (domenets
  `id` er UUID ved persistering). Avvist (samme som ADR 0141).

## Konsekvenser

- DB er selvbeskrivende: fixture-id-en bor i `recipes.external_id`, ikke bare implisitt i en web-side
  gjetting. Nye publiserte oppskrifter trenger ingen unntakskart-oppføring.
- Krever **migrasjon mot DEV** (workflow `migrate-supabase-development.yml`) + **re-seed av det
  publiserte korpuset** (workflow `seed-published-corpus-dev.yml`) for at eksisterende rader skal få
  `external_id`. Begge idempotente.
- Eksempel-/needs_review-rader som ikke seedes fra det publiserte korpuset beholder `external_id = NULL`
  (utenfor omfang; live-broen leser kun publiserte oppskrifter). Eksempel-seeden er bevisst ikke endret
  – `recipe-rod-linsegryte` deler fixture-id med en publisert oppskrift, og den publiserte seeden er den
  autoritative skriveren av den raden.
- Degraderer pent uten Supabase: fallback-stien (`recipe-${slug}` + unntakskart, verifisert) er beholdt
  for rader uten `external_id`. Eggerøre beholder substitusjoner/overlegg (nøklet på `recipe-eggerore`).
- Verifisert med `pnpm lint`/`typecheck`/`test` + `next build`. Pg-integrasjonstesten
  (`publishedCorpusSeed.pg.test.ts`) kjører hele migrasjonssettet inkl. den nye kolonnen i CI.
