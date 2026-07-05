-- Strammer inn SELECT-policyene på user_ratings og favorites til KUN egne rader (auth.uid() = user_id).
--
-- Bakgrunn (sikkerhet): De opprinnelige policyene fra 20260611150000 ga enhver innlogget bruker
-- `select ... using (true)` på user_ratings og favorites. Det eksponerte RÅ rader per bruker – dvs.
-- hvem som har vurdert/favorisert hva (koblet til user_id) – for alle andre innloggede brukere, ikke
-- bare de offentlige aggregatene. Appen leser aggregatene (snitt/antall) via service-role-klienten
-- (omgår RLS uansett, se lib/ratings/live-ratings.ts) og leser brukerens EGNE rader via auth-klienten
-- med `.eq('user_id', …)` (lib/ratings/my-ratings.ts, lib/favorites/favorites.ts). Ingen kodesti er
-- avhengig av kryss-bruker-lesing via auth-klienten, så innstrammingen er ren gevinst uten funksjonstap.
--
-- Skrive-/endre-/slette-policyene er allerede korrekt avgrenset til egne rader og røres ikke her.
--
-- Som 20260611150000 er blokken betinget av at auth.uid() finnes (Supabase), så plain-Postgres-CI
-- (uten auth-skjema) hopper over og fortsatt går grønt. Idempotent: drop policy if exists + create.

do $$
begin
  if to_regprocedure('auth.uid()') is null then
    raise notice 'auth.uid() finnes ikke (plain Postgres) – hopper over innstramming av lese-policyer.';
    return;
  end if;

  -- user_ratings: les KUN egne rader (var: using (true)). Aggregater leses server-side via service_role.
  execute 'drop policy if exists user_ratings_select on user_ratings';
  execute 'create policy user_ratings_select on user_ratings for select to authenticated using (auth.uid() = user_id)';

  -- favorites: les KUN egne rader (var: using (true)).
  execute 'drop policy if exists favorites_select on favorites';
  execute 'create policy favorites_select on favorites for select to authenticated using (auth.uid() = user_id)';
end $$;
