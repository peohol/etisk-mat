-- Per-bruker-RLS for user_ratings, user_preferences og favorites (auth-sporet; ADR 0046).
-- Kjøres MANUELT mot Supabase-prosjektet. Ingen tilkobling fra repoet.
--
-- Policyene bruker auth.uid(), som BARE finnes i Supabase (auth-skjemaet). Hele blokken er derfor
-- betinget: i plain-Postgres-CI (uten auth-skjema) hopper vi over policy-opprettelsen, så
-- migrasjonskjøringen i CI fortsatt går grønt. service_role omgår RLS uansett (server-import).
--
-- Semantikk:
--  - Innloggede brukere kan LESE alle vurderinger/favoritter (aggregater er offentlige i appen),
--    men kun SKRIVE/ENDRE/SLETTE sine egne rader (auth.uid() = user_id).
--  - user_preferences er private: brukeren kan kun lese/skrive sin egen rad.

do $$
begin
  if to_regprocedure('auth.uid()') is null then
    raise notice 'auth.uid() finnes ikke (plain Postgres) – hopper over per-bruker-policyer.';
    return;
  end if;

  -- user_ratings: les alt (innlogget), skriv kun egne.
  execute 'drop policy if exists user_ratings_select on user_ratings';
  execute 'create policy user_ratings_select on user_ratings for select to authenticated using (true)';
  execute 'drop policy if exists user_ratings_insert_own on user_ratings';
  execute 'create policy user_ratings_insert_own on user_ratings for insert to authenticated with check (auth.uid() = user_id)';
  execute 'drop policy if exists user_ratings_update_own on user_ratings';
  execute 'create policy user_ratings_update_own on user_ratings for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)';
  execute 'drop policy if exists user_ratings_delete_own on user_ratings';
  execute 'create policy user_ratings_delete_own on user_ratings for delete to authenticated using (auth.uid() = user_id)';

  -- favorites: les alt (innlogget), skriv kun egne.
  execute 'drop policy if exists favorites_select on favorites';
  execute 'create policy favorites_select on favorites for select to authenticated using (true)';
  execute 'drop policy if exists favorites_insert_own on favorites';
  execute 'create policy favorites_insert_own on favorites for insert to authenticated with check (auth.uid() = user_id)';
  execute 'drop policy if exists favorites_delete_own on favorites';
  execute 'create policy favorites_delete_own on favorites for delete to authenticated using (auth.uid() = user_id)';

  -- user_preferences: helt private (kun egen rad).
  execute 'drop policy if exists user_preferences_select_own on user_preferences';
  execute 'create policy user_preferences_select_own on user_preferences for select to authenticated using (auth.uid() = user_id)';
  execute 'drop policy if exists user_preferences_upsert_own on user_preferences';
  execute 'create policy user_preferences_upsert_own on user_preferences for insert to authenticated with check (auth.uid() = user_id)';
  execute 'drop policy if exists user_preferences_update_own on user_preferences';
  execute 'create policy user_preferences_update_own on user_preferences for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)';
  execute 'drop policy if exists user_preferences_delete_own on user_preferences';
  execute 'create policy user_preferences_delete_own on user_preferences for delete to authenticated using (auth.uid() = user_id)';
end $$;
