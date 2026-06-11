# ADR 0043: Persistenslag for brukervurderinger (user_ratings)

- Status: Akseptert
- Dato: 2026-06-11
- Relatert: ADR 0036 (vurderinger som brukerstatistikk, ikke plattformskår), `packages/domain/src/userRating.ts`

## Kontekst

Domenet har allerede `UserRating` med aggregeringsregler (`upsertUserRating`, `dedupeUserRatings`,
`aggregateUserRatings`, `userRatingStats`): kun innloggede brukere kan vurdere, og ÉN vurdering per
bruker per oppskrift (ny erstatter gammel). Det manglet et **persistenslag**. Repo-eier har gitt grønt
lys til å bygge datafundamentet (uten å koble på Supabase Auth ennå – v1 utsetter eksterne
tilkoblinger).

## Beslutning

1. **Tabell `user_ratings`** (migrasjon `20260611120000`): `id` (uuid PK), `recipe_id`, `user_id`,
   `stars` (1–5 CHECK), `is_example_data`, `created_at`, `updated_at`, og **`UNIQUE(user_id,
   recipe_id)`** som håndhever «én vurdering per bruker per oppskrift». RLS aktivert UTEN policyer
   (server-only via service_role), konsistent med øvrige tabeller. `verify.sql` sjekker tabell + RLS +
   unik-constrainten.
2. **Repository** (`SupabaseUserRatingRepository`, speiler Score-repositoryet): validerer mot
   `UserRating` (Zod) før lagring, UUID-policy på id/recipeId/userId. `upsert` betyr «avgi/erstatt
   stemme» (DB-upsert på (user_id, recipe_id)); `save` er insert (seed/ny). `listForRecipe` /
   `statsForRecipe` / `aggregateForRecipe` gir brukerstatistikk (deduplisert per bruker).
3. **`user_id` er polymorf** mot et fremtidig auth-bruker-id og har ingen hard FK i denne fasen (kun
   UUID-format), som `scores.subject_id`.

## Bevisst utsatt (når Supabase Auth kobles på)

- **Per-bruker-RLS-policyer**: `auth.uid() = user_id` for INSERT/UPDATE/DELETE, og lese-aggregat via
  en SECURITY DEFINER-funksjon. Legges i egen migrasjon når auth-skjemaet finnes (ellers ville
  `auth.uid()` brutt plain-Postgres-CI).
- **Innlogging/auth-UI** og stemme-handlinger i web-appen.

## Konsekvenser

- Datakontrakten + lagringssemantikken er på plass og testet; det gjenstår kun å koble på auth + UI
  for at ekte brukere kan stemme. Ingen live tilkobling skjer i v1.
