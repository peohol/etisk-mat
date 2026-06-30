# ADR 0143: Oppskrifts-bundlet pensjoneres; synkron referansedata flyttes til en prod-trygg kilde (steg 2 – del D)

- Status: Akseptert
- Dato: 2026-06-30
- Relaterte: ADR 0141 (web leser publiserte oppskrifter live – del B), ADR 0142 (sekundærflatene live
  – del C), ADR 0133 (seed publisert korpus til DB – steg 1), ADR 0071 (publiserte oppskrifter bakt
  inn som bundlet JSON fordi Vercel-serverless ikke kan lese `data/pipeline/` i runtime), ADR 0070
  (bundle-visning), ADR 0104 (strukturerte steg), ADR 0113 (admin enter_data-bevis), ADR 0082 (admin
  godkjenner needs_review i appen), ADR 0132 (admin-overlegg nøklet på fixture-id), ADR 0025/0049
  (deterministisk fixture-id → UUIDv5). CLAUDE.md-prinsipp 1 (provenance), 3 (Zod-validering).

## Kontekst

Etter del B (ADR 0141) og del C (ADR 0142) leser ALLE produksjonsflater de publiserte oppskriftene
LIVE fra Supabase. Det innebakte bundlet `apps/web/src/data/published-recipes.generated.json`
(generert av `scripts/sync-published-recipes.mjs` / `pnpm sync:recipes`) ble likevel BEVISST beholdt
i v1 med en innsnevret rolle: (a) degraderings-fallback for oppskrifts-lese-stiene uten Supabase,
(b) synkron REFERANSEDATA (ingrediens-utkast + admin-bevis + reviewable) som den uendrede
skåringsstien + ingredienskatalogen leser ved MODUL-INIT, og (c) Node-testfixtur.

Del D pensjonerer bundlet helt. Den harde blokkereren (ADR 0071) er at web ikke kan lese
`data/pipeline/` fra filsystemet i runtime på Vercel, så alt som leses ved prod-modul-init MÅ ha en
committet, synkron kilde. Tidligere var den kilden hele oppskrifts-bundlet. Innsikten her er at det
som FAKTISK leses synkront ved prod-init ikke er oppskriftene selv, men en liten, stabil referansedata:

- **Ingrediens-utkast** (`ingredientDrafts`, 5 stk): limesaft, kajennepepper, kjernemelk, pico de
  gallo, vaniljeekstrakt – brukt av skåringsstien (`mvtIngredientById`), katalogen, veiledet matlaging,
  substitusjons-/datalån-admin og oppskrifts-redigering.
- **Admin-bevis** (`adminEvidence`, 0 stk i dag): enter_data-bevis (ADR 0113) som union-es inn i
  bevis-oppslaget for web-skåringen.
- **Reviewable** (0 stk i dag): needs_review-kandidater admin kan godkjenne i appen (ADR 0082).
- **Ingrediens-katalogen** (`publishedIngredients`): en SYNKRON modul-konstant som søk, handleliste og
  «hva kan jeg lage» bruker synkront. Den trenger bare SETTET av distinkte ingrediens-id-er brukt i de
  publiserte oppskriftene – ikke oppskriftene selv.

## Beslutning

### 1. Prod-trygg, synkron referansedata i et lite committet, IKKE-oppskrifts datasett

Ny committet fil `apps/web/src/data/pipeline-reference.generated.json` (generert av det nye
`scripts/sync-pipeline-reference.mjs` / `pnpm sync:reference`) holder den synkrone referansedataen:

```jsonc
{ "ingredientDrafts": [...], "adminEvidence": [...], "reviewable": [...], "recipeIngredientIds": [...] }
```

`recipeIngredientIds` er de DISTINKTE ingrediens-id-ene brukt i de publiserte oppskriftene –
katalogens nye prod-trygge kilde, uten å dra med selve oppskriftene. Den synkrone seamen i
`published-recipes.ts` er nå `loadPipelineReference()` (validert mot domeneskjemaene, prinsipp 3) som
erstatter `loadStaticPipelineData()`. Ingrediens-katalogen (`buildPublishedIngredients`) bygges fra
`recipeIngredientIds` i stedet for fra `.recipes`, så den forblir synkron uten å lese oppskrifter ved
modul-init. `pipelineRecipeView`/`applyRecipeOverrideIfAny`/`scoresFromRecipeResult` er UENDRET (samme
krav som ADR 0141/0142): de synkrone modul-kartene (`mvtIngredientById` inkl. utkast,
`adminEvidenceByIngredientId`) mates nå fra referansedataen i stedet for fra bundlet.

### 2. Oppskriftene: live fra DB, med en Node-only filsystem-fallback i dev/CI/tester

De publiserte oppskriftene leses live fra Supabase (uendret fra del B/C). For dev/CI/tester – der
Supabase ikke er konfigurert – er fallbacken nå en Node-only filsystem-loader
(`apps/web/src/data/pipeline-corpus.ts`, `loadFallbackRecipes()`) som leser oppskriftene fra
`data/pipeline/` med strukturerte steg joinet inn (ADR 0104) og validert mot `Recipe`. Joinen speiler
den tidligere `sync-published-recipes.mjs`-logikken NØYAKTIG, så fallback-/test-oppskriftene er bit-for-
bit identiske med det gamle bundlet (de ~15 pinnede skår-/nærings-testene er uendret). Loaderen finner
`data/pipeline/` robust (oppovergang fra både modul-plassering og `process.cwd()`), så vitest, `pnpm
dev` og turbo finner korpuset uavhengig av cwd.

**Bevisst beslutning om prod-fallback (jf. oppgavens «behold KUN en degraderings-fallback hvis
nødvendig»):** filsystem-loaderen brukes ALDRI ved prod-modul-init – den kalles kun ved forespørselstid
inne i `loadPublishedPipelineData`. `data/pipeline/**` tracer allerede inn i serverless-funksjonene på
Vercel (ADR 0059, `outputFileTracingIncludes` i `next.config.mjs`, PR #166) fordi admin-køen leses i
runtime der; loaderen finner derfor korpuset også i prod og serverer build-tids-snapshotet som fallback
hvis Supabase skulle være nede. Det gir SAMME resiliens som det gamle bundlets fallback, men uten å sende
den separate 10k-linjers JSON-fila – vi gjenbruker den allerede-deployede køen i stedet for å duplisere
den. Normalstien er uansett live-DB (autoritativ kilde, provenance-prinsippet); fallbacken er ren
degradering. Vi innfører IKKE et nytt committet oppskrifts-snapshot kun for prod – det ville duplisert
den traced køen.

### 3. De synkrone test-visningsmodellene flyttes til et Node-only fixtur

`recipeViews`/`recipeViewBySlug` (kun konsumert av tester) er flyttet fra `recipe-data.ts` til
`apps/web/src/lib/recipe-data.fixtures.ts`, som bygger dem fra `loadFallbackRecipes()`. De var
`export const` evaluert ved modul-init av `recipe-data.ts` (lastes alltid, også i prod); ved å flytte
dem til en modul som bare testene importerer, trigges filsystem-lesingen aldri ved prod-init.
`pipelineRecipesById`-defaulten for `pipelineRecipeView` er nå et TOMT kart (ingen publisert oppskrift
bruker `subRecipeId`, så utflatingen er en no-op; de live stiene + fixturet sender uansett inn sitt
eget sett).

### 4. Id-broens invariant-test re-pekt til den committede fasiten

`recipe-id-bridge.test.ts` verifiserer at `recipeFixtureIdForSlug(slug)` matcher fixture-id-en for alle
publiserte oppskrifter. Den leser nå korpuset via `loadFallbackRecipes()` (committet `data/pipeline/`)
og utkast-id-ene via `loadPipelineReference()`. Vi innførte IKKE et eget `slug → fixture-id`-manifest:
`data/pipeline/` ER allerede den committede fasiten broen verifiseres mot, så et manifest ville bare
duplisert den.

### 5. `recipes.external_id` – fortsatt utsatt

Som i ADR 0141/0142: å lagre fixture-id-en i en `recipes.external_id`-kolonne (migrasjon + RPC + mapper
+ re-seed) ville gjort DB selvbeskrivende og fjernet `recipe-${slug}`+unntakskart-broen, men det er
write-path-arbeid utenfor lese-/bundle-pensjoneringen. Den verifiserte broen (ADR 0141) dekker korpuset
trygt. Utsatt – kan tas som eget spor senere.

## Konsekvenser

- `published-recipes.generated.json` (10 809 linjer) + `sync-published-recipes.mjs` + `pnpm sync:recipes`
  er SLETTET. Prod-bunten inneholder ikke lenger et frosset oppskrifts-snapshot.
- Ny, liten committet referansedata (`pipeline-reference.generated.json`) + `pnpm sync:reference`
  regenererer den. Den må committes når en ny ingrediens publiseres/tas i bruk eller et admin-bevis/
  en needs_review-kandidat legges til – men ikke for vanlige oppskriftsendringer (de er live).
- Ingrediens-katalogen bygges fra `recipeIngredientIds`; `published-ingredients.test.ts` verifiserer
  fortsatt at katalogen speiler ingrediensene i `data/pipeline/`-korpuset (fanger en stale referansedata).
- Id-nøklingen bevares: live-stiene arver den verifiserte id-broen, og fixturet/​testene kjører mot
  `data/pipeline/`-fasiten. Eggerøre beholder substitusjoner/overlegg (nøklet på `recipe-eggerore`).
- Degraderer pent uten Supabase i dev/CI/tester (filsystem-fallback) OG i prod (den traced køen leses
  som fallback hvis Supabase er nede) – uten å sende et eget oppskrifts-bundle (se over).
- Ingen migrasjon/re-seed/manuell handling kreves. Verifisert med `pnpm lint`/`typecheck`/`test`
  (2012 tester) + `next build` (ren – ingen nye advarsler om `node:fs`/bundling).
