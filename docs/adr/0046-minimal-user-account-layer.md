# ADR 0046: Minimalt brukerkonto-lag (domenemodeller)

- Status: Akseptert
- Dato: 2026-06-11
- Relatert: ADR 0043 (brukervurderinger), ADR 0045 (preferanser/matching), auth-sporet

## Kontekst

Repo-eier vil ha innlogging (e-post som brukernavn) og brukerfunksjoner: vurdere retter, favoritter,
standard oppskriftsfiltre og ingrediens-preferanser. Eksplisitt krav: **så lite personopplysninger som
mulig** – ingen navn/adresse/telefon/profilbilde. Dette ADR-et legger domenekontraktene; auth-
tilkobling og persistens kommer senere (krever repo-eiers Supabase-prosjekt/nøkler).

## Beslutning (domenemodeller, ingen auth-avhengighet)

- **`UserProfile`**: kun `id` (= auth-bruker-id) + `email` + tidsstempler. INGEN andre
  personopplysninger. E-post/passord forvaltes av auth-laget; profilen speiler bare id + e-post.
- **`RecipeFilterPreferences`**: lagrede standardvalg for oppskriftsfiltrering (sort, måltidstagger,
  minste helseskår, kun kildebelagt, skjul foreløpige, diett-flagg) – speiler web-filtrene.
- **`UserPreferences`**: `userId` + `recipeFilters` + `ingredients` (gjenbruker `IngredientPreferences`
  fra ADR 0045) + `updatedAt`.
- **`Favorite`**: `{ id, userId, kind: recipe|ingredient, subjectId, createdAt }`. Én per (bruker, type,
  subjekt) håndheves i persistenslaget.

## Personvern

Eneste direkte personopplysning vi lagrer selv er e-post (brukernavn). All annen data er
mat-/preferansevalg knyttet til en uuid. Dette holder PII-flaten minimal (dataminimering).

## Konsekvenser

- Kontraktene er klare og testet; neste steg er migrasjoner + repository (persistens) og deretter
  auth-tilkobling + UI. `UserPreferences.ingredients` + `matchRecipesByPantry` er allerede koblet
  konseptuelt, så innlogget «hva kan jeg lage» + filtre faller på plass når persistens/auth finnes.
