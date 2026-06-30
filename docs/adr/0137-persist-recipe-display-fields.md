# ADR 0137: Persistér oppskriftenes visningsfelter (forutsetning for live DB-lesing, steg 2)

- Status: Akseptert
- Dato: 2026-06-30
- Relaterte: ADR 0133 (seed publisert korpus til databasen – steg 1; denne ADR-en er forutsetningen
  for steg 2: web leser oppskrifter live fra databasen), ADR 0026/0104 (`RecipeStep`/strukturerte
  steg), ADR 0123 (`countedUnit`), ADR 0099 (form), ADR 0120 (`subRecipeId`). Codex-review på #379
  flagget gapet. CLAUDE.md-prinsipp 3 (Zod-validering) + 8 (aggregering fra underliggende data).

## Kontekst

`recipes`-tabellen + `recipeRow.ts`-mapperen + de atomiske RPC-ene lagret bare et delsett av
`Recipe`-feltene: `title/slug/description/servings/steps`(flat)`/tags/status/kilde` og linjefeltene
`display*`/`canonical*`/`note`/`section`/`optional`/`subRecipeId`. Web-visningen (`recipe-data.ts` –
oppskriftskort + matlagingsmodus) bruker i tillegg:

- Oppskriftsnivå: `totalTimeMinutes`, `equipment`, `preparationSteps`, `cookingSteps`,
  `structuredSteps`.
- Linjenivå: `countedUnit` (telt delenhet) og `form` (finhakket/revet).

Disse ble droppet ved skriving. Det spilte ingen rolle så lenge web leste oppskriftene fra det
innebakte bundlet (`published-recipes.generated.json`), men **steg 2** (web leser oppskrifter/
ingredienser live fra databasen) krever at databasen faktisk holder ALLE visningsfeltene – ellers
ville DB-lesingen vist oppskrifter uten tilberedningstid, utstyr, prep/tilberedningssteg osv.

## Beslutning

Utvid recipe-persistenslaget til å lagre visningsfeltene, additivt og bakoverkompatibelt:

- **Migrasjon `20260630120000_recipe_display_fields.sql`:** nye NULLABLE/additive kolonner –
  `recipes.total_time_minutes` (int, CHECK > 0), `recipes.equipment`/`preparation_steps`/
  `cooking_steps` (`text[]`, default `'{}'`), `recipes.structured_steps` (`jsonb`, NULL = ikke
  generert), `recipe_ingredients.counted_unit`/`form` (`text`). Begge RPC-ene
  (`insert_/upsert_recipe_with_ingredients`) `create or replace`-es videre fra den nyeste versjonen
  (20260627120000) med de nye feltene; tekst-array-feltene leses med samme `array_agg`-mønster som
  `steps`/`tags`, og `structured_steps` settes kun når payloaden er en jsonb-array. Eksisterende
  kallere (uten feltene) lagrer uendret. EXECUTE reasserteres (server-only).
- **Mapper (`recipeRow.ts`):** `RecipeRow`/`RecipeIngredientRow` + `toRecipeRow`/
  `toRecipeIngredientRow`/`fromRecipeRow` tar med de nye feltene (full round-trip).
- **Verify (`supabase/test/verify.sql`):** sjekk (17) håndhever at kolonnene finnes.

Skår lagres fortsatt ikke (re-beregnes deterministisk, jf. ADR 0133).

## Konsekvenser

- Databasen kan nå holde HELE den viste oppskriften. Etter at migrasjonen er kjørt mot DEV og
  korpuset er re-seedet, speiler DB-radene `published-recipes.generated.json` fullt ut.
- Lukker den dokumenterte forutsetningen for steg 2; selve omleggingen av web-lesestiene
  (`recipe-data.ts`/`published-recipes.ts`/`published-ingredients.ts`) til å lese fra databasen +
  pensjonering av det innebakte bundlet kommer som egen PR.
- Verifisert med mapper-round-trip-test (`recipeRow.test.ts`) + utvidet pg-integrasjonstest
  (`publishedCorpusSeed.pg.test.ts`: tilberedningstid/utstyr overlever DB-tegningen).
