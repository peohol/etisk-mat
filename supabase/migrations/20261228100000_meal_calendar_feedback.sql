-- Måltidskalenderen, leveranse 2 «Hverdagen endrer seg», tredje del: valgfri statistikk etter matlagingen, og «Ikke
-- foreslå igjen». Additivt. Alt er privat (RLS) og slettes med kontoen (`USER_OWNED_TABLES`).

-- Brukerens valg for kalenderen. Mangler raden, føres det ingen statistikk.
create table if not exists meal_calendar_settings (
  user_id uuid primary key,
  tracks_cooking boolean not null default false
);
alter table meal_calendar_settings enable row level security;

-- Det brukeren selv noterer om én matlaging. Atskilt fra stjernene på oppskriftssiden, som alle ser snittet av.
-- Angres matlagingen, forsvinner notatet med den.
create table if not exists dish_feedback (
  user_id uuid not null,
  preparation_id uuid not null,
  minutes integer check (minutes between 1 and 1440),
  difficulty text check (difficulty in ('easy', 'medium', 'hard')),
  taste smallint check (taste between 1 and 5),
  -- Ny for hver lagring, så et gammelt skjermbilde ikke overskriver et nyere notat.
  version uuid not null default gen_random_uuid(),
  primary key (user_id, preparation_id),
  foreign key (user_id, preparation_id) references preparations (user_id, id) on delete cascade,
  check (num_nonnulls(minutes, difficulty, taste) > 0)
);
alter table dish_feedback enable row level security;

-- Retter brukeren ikke vil ha foreslått. Gjelder til raden slettes. Retten finnes fortsatt i søk.
create table if not exists dish_blocks (
  user_id uuid not null,
  recipe_id text not null check (length(recipe_id) between 1 and 200),
  created_at timestamptz not null default now(),
  primary key (user_id, recipe_id)
);
alter table dish_blocks enable row level security;

do $$
declare
  t text;
  grantee text;
begin
  foreach t in array array['meal_calendar_settings', 'dish_feedback', 'dish_blocks'] loop
    execute format('revoke all on %I from public', t);
    foreach grantee in array array['anon', 'authenticated'] loop
      if to_regrole(grantee) is not null then execute format('revoke all on %I from %I', t, grantee); end if;
    end loop;
    if to_regrole('service_role') is not null then
      execute format('grant select, insert, update, delete on %I to service_role', t);
    end if;
  end loop;

  if to_regprocedure('auth.uid()') is null then
    raise notice 'auth.uid() finnes ikke (vanlig Postgres). Hopper over tilgangen for brukerne.';
    return;
  end if;
  foreach t in array array['meal_calendar_settings', 'dish_feedback', 'dish_blocks'] loop
    execute format('drop policy if exists %I on %I', t || '_own', t);
    execute format(
      'create policy %I on %I for all to authenticated
         using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      t || '_own', t);
    execute format('grant select, insert, delete on %I to authenticated', t);
  end loop;
  -- Eieren og matlagingen kan aldri endres.
  grant update (minutes, difficulty, taste, version) on dish_feedback to authenticated;
end $$;
