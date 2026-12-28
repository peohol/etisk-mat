-- Måltidskalenderen, leveranse 1 «Dagens middag» (docs/plans/maltidsplanlegging-teknisk.md): hva brukeren har
-- planlagt, og hva som faktisk er laget. Rester, porsjoner og vurdering kommer med leveransene som bruker dem.
--
-- Additivt. Brukeren når bare sine egne rader (RLS). `user_id` = auth.users.id uten hard FK, som i de andre
-- brukertabellene; radene slettes sammen med kontoen (`USER_OWNED_TABLES`).

-- Av- og påslag uten ny utrulling. Mangler raden, er funksjonen av. Dataene beholdes når den er av.
create table if not exists feature_switches (
  name text primary key,
  enabled boolean not null,
  updated_at timestamptz not null default now()
);
insert into feature_switches (name, enabled) values ('meal_calendar', true) on conflict (name) do nothing;
alter table feature_switches enable row level security;

-- Én rett til ett måltid én dag. Raden endres aldri, så to enheter kan ikke overskrive hverandre: samme rett to
-- ganger samme dag stoppes av den unike nøkkelen.
create table if not exists planned_dishes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  planned_on date not null,
  meal text not null check (length(meal) between 1 and 40),
  recipe_id text not null check (length(recipe_id) between 1 and 200),
  created_at timestamptz not null default now(),
  unique (user_id, planned_on, meal, recipe_id),
  -- For koblingen fra `preparations`, som også må stemme på eieren.
  unique (user_id, id)
);
alter table planned_dishes enable row level security;

-- Retten slik den var da den ble laget: varer, næring, pris og skår. Uten persondata, én rad per versjon for alle.
-- Skrives bare av serveren, så ingen bruker kan endre innholdet for andre.
create table if not exists recipe_snapshots (
  fingerprint text primary key check (fingerprint ~ '^[0-9a-f]{64}$'),
  recipe_id text not null,
  content jsonb not null,
  created_at timestamptz not null default now()
);
alter table recipe_snapshots enable row level security;

-- En rett som er laget. Én rad per planlagt rett, så to trykk på «Ferdig!» gir én registrering. En laget rett kan
-- ikke tas bort fra kalenderen før registreringen er angret.
create table if not exists preparations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  planned_dish_id uuid not null,
  recipe_fingerprint text not null references recipe_snapshots (fingerprint),
  cooked_on date not null,
  created_at timestamptz not null default now(),
  unique (user_id, planned_dish_id),
  foreign key (user_id, planned_dish_id) references planned_dishes (user_id, id)
);
alter table preparations enable row level security;
create index if not exists preparations_recipe_fingerprint_idx on preparations (recipe_fingerprint);

do $$
declare
  t text;
  grantee text;
begin
  foreach t in array array['feature_switches', 'recipe_snapshots', 'planned_dishes', 'preparations'] loop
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
  foreach t in array array['planned_dishes', 'preparations'] loop
    execute format('drop policy if exists %I on %I', t || '_own', t);
    execute format(
      'create policy %I on %I for all to authenticated
         using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      t || '_own', t);
    -- Ingen update: radene legges til og tas bort.
    execute format('grant select, insert, delete on %I to authenticated', t);
  end loop;
end $$;
