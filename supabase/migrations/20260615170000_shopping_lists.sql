-- «Min handleliste» per innlogget bruker (ADR 0086): planlagte retter + avkryssede ingredienser.
-- Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.
--
-- Én rad per bruker (user_id som PK), som user_preferences. De planlagte rettene og avkryssingene
-- lagres som jsonb; ingrediensmengdene og prisanslagene på handlelista UTLEDES i app-laget fra
-- rettenes oppskriftsdata (ikke lagret). user_id = auth.users.id, polymorft uten hard FK i denne
-- fasen (UUID-format håndheves i repository-laget), som user_preferences/favorites.
--
-- RLS aktiveres, og per-bruker-policyene (auth.uid() = user_id) legges på betinget: i plain-Postgres-
-- CI (uten auth-skjema) hoppes policy-opprettelsen over, slik at migrasjonskjøringen går grønt.
-- service_role omgår RLS (server-import). Handlelista er privat (kun egen rad), som user_preferences.

create table if not exists shopping_lists (
  user_id uuid primary key,
  planned_recipes jsonb not null default '[]'::jsonb,
  checked_ingredient_ids jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null
);
alter table shopping_lists enable row level security;

do $$
begin
  if to_regprocedure('auth.uid()') is null then
    raise notice 'auth.uid() finnes ikke (plain Postgres) – hopper over per-bruker-policyer for shopping_lists.';
    return;
  end if;

  execute 'drop policy if exists shopping_lists_select_own on shopping_lists';
  execute 'create policy shopping_lists_select_own on shopping_lists for select to authenticated using (auth.uid() = user_id)';
  execute 'drop policy if exists shopping_lists_insert_own on shopping_lists';
  execute 'create policy shopping_lists_insert_own on shopping_lists for insert to authenticated with check (auth.uid() = user_id)';
  execute 'drop policy if exists shopping_lists_update_own on shopping_lists';
  execute 'create policy shopping_lists_update_own on shopping_lists for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)';
  execute 'drop policy if exists shopping_lists_delete_own on shopping_lists';
  execute 'create policy shopping_lists_delete_own on shopping_lists for delete to authenticated using (auth.uid() = user_id)';
end $$;
