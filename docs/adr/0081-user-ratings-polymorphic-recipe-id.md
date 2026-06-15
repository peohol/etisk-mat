# ADR 0081: Brukervurderinger med polymorf recipe_id (uten hard FK)

- Status: Akseptert
- Dato: 2026-06-15
- Relatert: ADR 0043 (brukervurderinger), ADR 0046 (brukerlag/favoritter), ADR 0049 (eksempel-seed +
  fixture-id → UUIDv5), ADR 0070/0071 (publiserte pipeline-oppskrifter vises i appen)

## Kontekst

Brukervurderinger lagres i `user_ratings`, der `recipe_id` hadde en hard fremmednøkkel mot
`recipes(id) ON DELETE CASCADE`. Det krevde at en oppskrift fantes som rad i `recipes`-tabellen før
den kunne vurderes.

Men oppskriftene som faktisk **vises** i appen leses fra de publiserte pipeline-filene
(`data/pipeline/recipes/`, ADR 0070/0071) og ligger **ikke** i `recipes`-tabellen. De eneste radene i
tabellen kom fra dev-seeden av eksempeldataene (ADR 0049). Resultatet var en bug: å vurdere en
publisert oppskrift feilet med en FK-violation («Klarte ikke å lagre vurderingen»), med mindre
oppskriften tilfeldigvis delte fixture-id med en seedet eksempeloppskrift. Konkret virket «Rød
linsegryte med gulrot» (delte id `recipe-rod-linsegryte` med eksempeldataene), mens «Ovnsbakte poteter
med hvitløk» og «Ovnsbakte rotgrønnsaker» feilet.

Det avslørende sporet: `favorites.subject_id` har bevisst **ingen** hard FK («polymorf … i denne
fasen»), som `user_ratings.user_id` og `scores.subject_id`. Favoritter virket derfor på alle
oppskrifter, mens vurderinger ikke gjorde det. Vurderingstabellen var rett og slett inkonsekvent med
resten av designet.

## Beslutning

`user_ratings.recipe_id` gjøres polymorf **uten** hard fremmednøkkel, nøyaktig som
`favorites.subject_id`. UUID-format håndheves fortsatt i repository-laget
(`SupabaseUserRatingRepository` validerer `recipeId` mot lagringspolicyen før DB). Oppskrifts-
identiteten er den deterministiske `fixture-id → UUIDv5`-mappingen (ADR 0049), uavhengig av om
oppskriften er persistert i databasen.

Endringen er en egen migrasjon (`20260615120000_user_ratings_drop_recipe_fk.sql`) som kjøres manuelt
mot Supabase, som de øvrige migrasjonene.

## Alternativ vurdert

Å seede alle publiserte pipeline-oppskrifter inn i `recipes`-tabellen for å tilfredsstille FK-en.
Forkastet: det dupliserer den fil-baserte sannheten (ADR 0070/0071) inn i databasen og krever en ny
seed-kjøring hver gang en oppskrift publiseres – mer vedlikehold for ingen reell integritetsgevinst,
siden formatet alt valideres i repository-laget.

## Konsekvenser

- Vurderinger virker nå på **alle** viste oppskrifter, også nye som publiseres senere.
- Vi mister `ON DELETE CASCADE`-opprydding via `recipes`, men publiserte oppskrifter ligger uansett
  ikke der. Når oppskrifter en gang persisteres i DB, kan en FK-/oppryddingsstrategi revurderes.
- Konsistent med favorites/scores/user_preferences: polymorfe subjekt-id-er uten hard FK i denne fasen.
