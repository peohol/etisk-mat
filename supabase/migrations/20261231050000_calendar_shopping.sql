-- Måltidskalenderen, leveranse 3 «Handleliste fra planen» (docs/plans/maltidsplanlegging-teknisk.md): handledager,
-- kryss og egne varer. Selve lista regnes ut fra rettene og lagres ikke. Additivt. Alt er privat (RLS) og slettes med
-- kontoen (`USER_OWNED_TABLES`).

-- Ukedagene brukeren handler. Mandag er 1. Tomt når brukeren ikke har valgt noen.
alter table meal_calendar_settings
  add column if not exists shopping_weekdays smallint[] not null default '{}'
    check (shopping_weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[] and cardinality(shopping_weekdays) <= 7);

-- Et kryss gjelder én vare til én rett. Da følger det retten når den flyttes, og forsvinner når den tas bort.
create table if not exists shopping_purchases (
  user_id uuid not null,
  planned_dish_id uuid not null,
  ingredient_id text not null check (length(ingredient_id) between 1 and 200),
  -- Mengden brukeren så. Null når oppskriften ikke oppgir noen.
  grams numeric check (grams between 0 and 1000000),
  created_at timestamptz not null default now(),
  primary key (user_id, planned_dish_id, ingredient_id),
  foreign key (user_id, planned_dish_id) references planned_dishes (user_id, id) on delete cascade
);
alter table shopping_purchases enable row level security;

-- Det brukeren selv skriver på lista.
create table if not exists shopping_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  text text not null check (length(btrim(text)) between 1 and 120),
  bought boolean not null default false,
  created_at timestamptz not null default now()
);
alter table shopping_items enable row level security;
create index if not exists shopping_items_user_idx on shopping_items (user_id, created_at);

do $$
declare
  t text;
  grantee text;
begin
  foreach t in array array['shopping_purchases', 'shopping_items'] loop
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
  foreach t in array array['shopping_purchases', 'shopping_items'] loop
    execute format('drop policy if exists %I on %I', t || '_own', t);
    execute format(
      'create policy %I on %I for all to authenticated
         using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      t || '_own', t);
    execute format('grant select, insert, delete on %I to authenticated', t);
  end loop;
  grant update (bought) on shopping_items to authenticated;
  grant update (grams) on shopping_purchases to authenticated;
  -- En upsert setter hele raden på nytt. Eieren kan likevel ikke endres, for policyen krever egen bruker-id etterpå.
  grant update on meal_calendar_settings to authenticated;
end $$;
