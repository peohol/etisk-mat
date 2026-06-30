# ADR 0141: Web leser publiserte oppskrifter live fra databasen (steg 2 – del B)

- Status: Akseptert
- Dato: 2026-06-30
- Relaterte: ADR 0133 (seed publisert korpus til DB – steg 1), ADR 0136 (persistér oppskriftenes
  visningsfelter – forutsetning), ADR 0025/0049 (deterministisk fixture-id → UUIDv5 i dev-seeds),
  ADR 0070/0071 (publiserte oppskrifter bakt inn som bundlet JSON), ADR 0132 (admin-overlegg nøklet
  på fixture-id), ADR 0124 (substitusjoner), ADR 0131 (datalån). CLAUDE.md-prinsipp 1 (provenance),
  3 (Zod-validering), 8 (aggregering fra underliggende data).

## Kontekst

Etter steg 1 (ADR 0133) holder Supabase hele det publiserte korpuset, og etter ADR 0136 holder
recipe-persistenslaget ALLE visningsfeltene. Men web-appen leste fortsatt oppskriftene fra det
innebakte bundlet `apps/web/src/data/published-recipes.generated.json` (generert av
`scripts/sync-published-recipes.mjs`). Del B legger om lese-stien så de brukerrettede flatene
(oppskriftsliste/-detalj, veiledet matlaging, «Brukes i»-listen på ingredienssiden) henter de
publiserte oppskriftene LIVE fra databasen per forespørsel.

Den rene seamen er `loadPublishedPipelineData()` i `apps/web/src/data/published-recipes.ts` – det
eneste stedet bundlet leses. Alt nedstrøms (overlegg + skår + datalån + kildedyr-velferd) bygger på
`PublishedPipelineData`, så ved å bytte kilden bak seamen arver hele kjeden DB-kilden.

### To harde problemer

**1. Id-nøkling (kritisk).** Web nøkler ALLE overlegg på oppskriftens VISNINGS-/fixture-id (f.eks.
`recipe-eggerore`): admin-overlegg (ADR 0132, `recipe_overrides.recipeId`), substitusjoner og
live-vurderinger (via en fixture→UUID-bro, samme som `live-ratings.ts`). Men dev-seeden (ADR 0133)
remapper fixture-id-ene til **UUIDv5** før skriving, og databasen lagrer KUN UUID-en (PK) + `slug` –
ikke den opprinnelige fixture-id-en. UUIDv5 er en enveis SHA-1-hash; den kan ikke reverseres. Leser
web oppskriftene rått fra DB, kommer de inn med UUID som `recipe.id` (og UUID på ingrediens-linjer/
`subRecipeId`), og da slutter overlegg/substitusjoner/vurderinger STILLE å matche.

**2. Sync → async.** `loadPublishedPipelineData()` var synkron med modulnivå-konsumenter. Når kilden
blir et nettverkskall må de brukerrettede lese-stiene bli request-scopet/async.

## Beslutning

### Id-broen: invertér den deterministiske fixture→UUIDv5-mappingen web-side (ingen skjemaendring)

Vi gjenoppretter fixture-id-ene i web, uten å endre databasen/skrive-stien, ved å INVERTERE den
samme deterministiske mappingen (`createFixtureIdToUuidMapper`, ADR 0025/0049) som seeden og
ratings/substitusjoner alt bruker:

- **Ingredienser:** web kjenner alle ingrediens-fixture-id-ene fra Matvaretabellen-korpuset
  (`matvaretabellenImport.ingredients`) + de statiske pipeline-utkastene. Vi bygger et `UUID → ing-id`-
  kart ved å beregne `uuidV5(fixtureId)` for hver kjent id.
- **Oppskrifter:** kandidat-fixture-id-en er `recipe-${slug}`, med et lite, eksplisitt unntakskart
  for de 3 eldre oppskriftene der fixture-id ≠ `recipe-${slug}` (`lasagne` →
  `recipe-lasagne-etisk-mat`, `ovnsbakte-poteter-med-hvitlok` → `recipe-ovnsbakte-poteter`,
  `rod-linsegryte-med-gulrot` → `recipe-rod-linsegryte`).
- **Hver mapping VERIFISERES** mot den faktiske lagrede UUID-en (`uuidV5(gjetning) === row.id`). Da
  kan broen aldri *stille* bomme: en oppskrift hvis fixture-id ikke kan verifiseres logges server-side
  og degraderer SYNLIG (overlegg for nettopp den oppskriften uteblir), i stedet for å vise feil data.
- Etter ombrokering (rewrite av `recipe.id`, hver linjes `ingredientId`, og `subRecipeId`)
  re-valideres oppskriften mot Zod-skjemaet `Recipe` (prinsipp 3) før den brukes.

Broen holdes i lese-kilden (`apps/web/src/lib/supabase/recipe-id-bridge.ts` +
`published-recipes.ts`); write-path, RPC-er, mapper og apply-/review-laget røres ikke.

#### Vurderte alternativer

- **Lagre fixture-id-en i en `recipes.external_id`-kolonne + re-seed.** Mest «riktig» på sikt (DB blir
  selvbeskrivende), men krever migrasjon + endring av den delte skrive-stien (RPC + mapper) + re-seed,
  altså write-path-arbeid som ligger utenfor Del Bs avgrensning (lese-kilden). Domenets `Recipe.id` er
  dessuten allerede UUID-en ved persistering, så å la mapperen returnere fixture-id ville brutt
  skrive-round-trippet. Utsatt; kan tas senere uten å bryte broen her.
- **Slim id-manifest committet i web.** Bedre enn det tunge bundlet, men fortsatt en generert fil å
  vedlikeholde. Den verifiserte `recipe-${slug}`+unntak-broen dekker korpuset uten en slik fil.

### Seamen blir async med statisk fallback

- `loadStaticPipelineData()` (synkron): dagens bundle-leser, uendret. Brukes som fallback (når Supabase
  ikke er konfigurert) og som kilde for `ingredientDrafts`/`reviewable`/`adminEvidence` (som i v1 fortsatt
  bor i bundlet; reviewable/adminEvidence er per nå tomme).
- `loadPublishedPipelineData()` (async, `react`-cache, server-only): leser de publiserte oppskriftene
  live via `SupabaseRecipeRepository.list()` (filtrert på `status: "published"`, id-ene brokeres),
  og beholder de øvrige feltene fra `loadStaticPipelineData()`. Degraderer til full statisk ved
  manglende env eller feil – kaster aldri (samme mønster som `getLiveRecipeRatings`/
  `loadActiveRecipeOverrides`).
- `publishedRecipeViews()` / `publishedRecipeViewBySlug()` / `publishedRecipes()` bygger nå fra den live
  dataen i alle grener (override/datalån/seed). `pipelineRecipeView` / `applyRecipeOverrideIfAny` /
  `scoresFromRecipeResult` er uendret; sub-oppskrift-oppslaget mates med request-settet.
- Sync-eksportene `recipeViews` / `recipeViewBySlug` (kun brukt av tester) og øvrige sync-konsumenter
  (admin-/ingrediensflater) peker nå på `loadStaticPipelineData()` – mekanisk, uten atferdsendring.

### Avgrensning i v1 (bevisst)

De brukerrettede lese-stiene leser live. Admin-/ingrediens-sekundærflater (ingrediensregister,
datalån, substitusjons-admin, admin-dashboard-tellingen, ingredienskatalogen) og testene blir på det
statiske bundlet inntil de flyttes i en senere del. Derfor BEHOLDES
`published-recipes.generated.json` + `pnpm sync:recipes` som fallback-/sekundærkilde (ikke slettet) –
tryggere i v1. Full pensjonering (sletting av fila + sync-steget) skjer når også sekundærflatene
leser live.

## Konsekvenser

- Brukerflaten viser nå oppskrifter (med skår, næring, pris, substitusjoner, overlegg, underoppskrift-
  noter) hentet ferskt fra databasen, mens id-nøklingen mot overleggene bevares verifisert.
- Ingen migrasjon/re-seed/manuell handling kreves; endringen er web-intern og degraderer pent uten
  Supabase (lokal dev/CI/tester upåvirket).
- Resten av bundle-pensjoneringen (sekundærflater + sletting av generert fil) er sporet i `TODO.md`.
- Verifisert med enhetstest av id-broen (alle 17 oppskrifter brokeres og verifiseres) +
  `pnpm lint`/`typecheck`/`test`/`build`.
</content>
</invoke>
