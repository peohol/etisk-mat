-- Fjern den harde fremmednøkkelen user_ratings.recipe_id → recipes(id) (ADR 0081).
-- Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.
--
-- BAKGRUNN: Oppskriftene som VISES i appen leses fra de publiserte pipeline-filene
-- (data/pipeline/recipes/, ADR 0070/0071) og ligger IKKE i `recipes`-tabellen. Den eneste grunnen til
-- at noen oppskrifter likevel fantes som rader var dev-seeden av eksempeldataene (ADR 0049). Den harde
-- FK-en krevde dermed at en oppskrift var seedet før den kunne vurderes – ellers feilet innstemmingen
-- med en FK-violation («Klarte ikke å lagre vurderingen»). Det rammet alle publiserte oppskrifter som
-- ikke tilfeldigvis delte fixture-id med en seedet eksempeloppskrift.
--
-- BESLUTNING: recipe_id gjøres polymorf UTEN hard FK i denne fasen, NØYAKTIG som favorites.subject_id,
-- user_ratings.user_id og scores.subject_id allerede er (ADR 0043/0046). UUID-format håndheves
-- fortsatt i repository-laget (SupabaseUserRatingRepository.assertIdPolicy). Oppskrifts-identiteten er
-- den deterministiske fixture-id → UUIDv5 (ADR 0049), uavhengig av om oppskriften er persistert i DB.
--
-- KONSEKVENS: Vurderinger kan ikke lenger ON DELETE CASCADE-ryddes via recipes (men publiserte
-- oppskrifter ligger uansett ikke der). Når oppskrifter en gang persisteres i DB, kan en opprydding/
-- FK-strategi revurderes i en egen migrasjon.

alter table user_ratings drop constraint if exists user_ratings_recipe_id_fkey;
