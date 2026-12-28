-- Måltidskalenderen, leveranse 2 «Hverdagen endrer seg», andre del: porsjoner og rester. Additivt.
--
-- Antall rester lagres ikke. Det er det som er laget, minus det som er spist samme dag, minus det som er brukt senere.

alter table planned_dishes
  -- Porsjonene som skal lages, og de som skal spises til dette måltidet. Null når brukeren ikke har sagt noe.
  add column if not exists servings integer check (servings between 1 and 50),
  add column if not exists eating_servings integer check (eating_servings between 0 and 50),
  -- Satt når måltidet er rester av en annen planlagt rett.
  add column if not exists leftovers_of uuid;

do $$
begin
  if not exists (select from pg_constraint where conname = 'planned_dishes_leftovers_fk') then
    alter table planned_dishes add constraint planned_dishes_source_key unique (user_id, id, recipe_id);
    -- Restene følger retten: byttes den ut, blir de rester av den nye, og fjernes den, forsvinner de.
    alter table planned_dishes add constraint planned_dishes_leftovers_fk
      foreign key (user_id, leftovers_of, recipe_id) references planned_dishes (user_id, id, recipe_id)
      on update cascade on delete cascade;
    alter table planned_dishes add constraint planned_dishes_leftovers_check check (
      leftovers_of is null
      or (leftovers_of <> id and coalesce(eating_servings, 0) > 0 and servings is null and not locked)
    );
    alter table planned_dishes add constraint planned_dishes_portions_check check (eating_servings <= servings);
  end if;
end $$;
create index if not exists planned_dishes_leftovers_idx on planned_dishes (user_id, leftovers_of)
  where leftovers_of is not null;

alter table preparations
  add column if not exists made_servings integer check (made_servings between 1 and 50),
  -- Spist samme dag. Null er ukjent, ikke null porsjoner.
  add column if not exists eaten_servings integer check (eaten_servings between 0 and 50);

do $$
begin
  if not exists (select from pg_constraint where conname = 'preparations_owner_key') then
    alter table preparations add constraint preparations_owner_key unique (user_id, id);
  end if;
end $$;

-- Rester som er spist en senere dag, eller kastet. Angres matlagingen, forsvinner de med den.
create table if not exists leftover_uses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  preparation_id uuid not null,
  -- Måltidet i kalenderen, når restene var planlagt.
  planned_dish_id uuid,
  kind text not null check (kind in ('eaten', 'discarded')),
  used_on date not null,
  servings integer not null check (servings between 1 and 50),
  created_at timestamptz not null default now(),
  unique (user_id, planned_dish_id),
  foreign key (user_id, preparation_id) references preparations (user_id, id) on delete cascade,
  foreign key (user_id, planned_dish_id) references planned_dishes (user_id, id)
);
create index if not exists leftover_uses_preparation_idx on leftover_uses (user_id, preparation_id);
alter table leftover_uses enable row level security;

-- Det kan aldri spises eller kastes mer enn det er laget, og rester som er lagt på en dag, er opptatt til da.
-- Tilberedningen låses først, så to samtidige registreringer ikke begge får den siste porsjonen.
create or replace function leftover_uses_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  cooked public.preparations;
  taken integer;
begin
  select * into cooked from public.preparations
    where user_id = new.user_id and id = new.preparation_id for update;
  -- Finnes den ikke, eller er den en annens, stopper fremmednøkkelen.
  if not found then return new; end if;
  if new.planned_dish_id is not null and not exists (
    select from public.planned_dishes
      where user_id = new.user_id and id = new.planned_dish_id
        and leftovers_of = cooked.planned_dish_id and eating_servings = new.servings
  ) then
    raise exception 'Måltidet er ikke rester av denne retten' using errcode = 'check_violation';
  end if;
  select coalesce(sum(servings), 0) into taken from (
    select servings from public.leftover_uses
      where user_id = new.user_id and preparation_id = new.preparation_id
    union all
    select eating_servings from public.planned_dishes d
      where user_id = new.user_id and leftovers_of = cooked.planned_dish_id
        and id is distinct from new.planned_dish_id
        and not exists (select from public.leftover_uses u where u.user_id = d.user_id and u.planned_dish_id = d.id)
  ) as portions;
  if cooked.made_servings is null or cooked.eaten_servings is null
     or cooked.eaten_servings + taken + new.servings > cooked.made_servings then
    raise exception 'Det er ikke så mange porsjoner igjen' using errcode = 'check_violation';
  end if;
  if new.used_on < cooked.cooked_on then
    raise exception 'Restene kan ikke brukes før retten er laget' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists leftover_uses_guard on leftover_uses;
create trigger leftover_uses_guard before insert on leftover_uses
  for each row execute function leftover_uses_guard();

create or replace function preparations_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  used integer;
  dish public.planned_dishes;
begin
  if tg_op = 'INSERT' then
    -- Registreringen starter med planens tall. De leses her, med retten låst, så en endring av porsjonene i samme
    -- øyeblikk aldri gir en registrering med gamle tall.
    select * into dish from public.planned_dishes
      where user_id = new.user_id and id = new.planned_dish_id for update;
    -- Finnes den ikke, eller er den en annens, stopper fremmednøkkelen.
    if not found then return new; end if;
    if dish.leftovers_of is not null then
      raise exception 'Rester lages ikke på nytt' using errcode = 'check_violation';
    end if;
    new.made_servings := dish.servings;
    new.eaten_servings := dish.eating_servings;
  end if;
  -- Restene som er brukt, og de som er lagt på en dag.
  select coalesce(sum(servings), 0) into used from (
    select servings from public.leftover_uses where user_id = new.user_id and preparation_id = new.id
    union all
    select eating_servings from public.planned_dishes d
      where user_id = new.user_id and leftovers_of = new.planned_dish_id
        and not exists (select from public.leftover_uses u where u.user_id = d.user_id and u.planned_dish_id = d.id)
  ) as portions;
  if coalesce(new.eaten_servings, 0) + used > coalesce(new.made_servings, 50)
     or (used > 0 and (new.made_servings is null or new.eaten_servings is null)) then
    raise exception 'Det er spist mer enn det er laget' using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists preparations_guard on preparations;
create trigger preparations_guard before insert or update on preparations
  for each row execute function preparations_guard();

-- Når en registrering angres, gjelder planen igjen. Er restene lagt om etter at retten ble laget, tar planen over
-- tallene derfra, så det aldri er planlagt flere rester enn det skal lages.
create or replace function preparations_undone() returns trigger
language plpgsql set search_path = '' as $$
declare
  planned_leftovers integer;
begin
  select sum(eating_servings) into planned_leftovers from public.planned_dishes
    where user_id = old.user_id and leftovers_of = old.planned_dish_id;
  update public.planned_dishes set servings = old.made_servings, eating_servings = old.eaten_servings
    where user_id = old.user_id and id = old.planned_dish_id
      and planned_leftovers > coalesce(servings - eating_servings, 0);
  return null;
end $$;
drop trigger if exists preparations_undone on preparations;
create trigger preparations_undone after delete on preparations
  for each row execute function preparations_undone();

-- Som før, og i tillegg er rester som er spist, historikk.
create or replace function planned_dishes_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select from public.preparations where planned_dish_id = old.id and user_id = old.user_id)
     or exists (select from public.leftover_uses where planned_dish_id = old.id and user_id = old.user_id) then
    raise exception 'Retten er laget eller spist' using errcode = 'object_not_in_prerequisite_state';
  end if;
  if old.locked and (new.planned_on, new.recipe_id) is distinct from (old.planned_on, old.recipe_id) then
    raise exception 'Retten er låst' using errcode = 'object_not_in_prerequisite_state';
  end if;
  return new;
end $$;

-- Lagrer porsjonene til én rett og dagene restene skal spises. Alt eller ingenting: stemmer ikke det brukeren så
-- (`seen`), endres ingenting. Gjelder planen til retten er laget, og deretter det som faktisk ble laget og spist.
create or replace function set_dish_portions(seen jsonb, portions jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  me constant uuid := (select auth.uid());
  dish public.planned_dishes;
  cooked public.preparations;
  current_leftovers jsonb;
  taken integer;
begin
  select * into dish from public.planned_dishes
    where user_id = me and id = (seen->>'id')::uuid and recipe_id = seen->>'recipeId' and leftovers_of is null
    for update;
  if not found then raise exception 'Kalenderen er endret' using errcode = 'no_data_found'; end if;
  select * into cooked from public.preparations where user_id = me and planned_dish_id = dish.id for update;

  select coalesce(jsonb_agg(jsonb_build_object('date', planned_on, 'servings', eating_servings) order by planned_on), '[]')
    into current_leftovers
    from public.planned_dishes d
    where user_id = me and leftovers_of = dish.id
      and not exists (select from public.leftover_uses u where u.user_id = me and u.planned_dish_id = d.id);
  if cooked.id is distinct from (seen->>'cookedId')::uuid
     or (cooked.id is null and dish.planned_on <> (seen->>'date')::date)
     or (case when cooked.id is null then dish.servings else cooked.made_servings end)
        is distinct from (seen->>'servings')::integer
     or (case when cooked.id is null then dish.eating_servings else cooked.eaten_servings end)
        is distinct from (seen->>'eating')::integer
     or current_leftovers <> seen->'leftovers' then
    raise exception 'Kalenderen er endret' using errcode = 'no_data_found';
  end if;

  select coalesce(sum(servings), 0) into taken from (
    select servings from public.leftover_uses where user_id = me and preparation_id = cooked.id
    union all
    select (item->>'servings')::integer from jsonb_array_elements(portions->'leftovers') as item
  ) as used;
  if taken > 0 and taken > coalesce((portions->>'servings')::integer - (portions->>'eating')::integer, 0) then
    raise exception 'Det er spist mer enn det er laget' using errcode = 'check_violation';
  end if;

  delete from public.planned_dishes d
    where user_id = me and leftovers_of = dish.id
      and not exists (select from public.leftover_uses u where u.user_id = me and u.planned_dish_id = d.id)
      and not exists (
        select from jsonb_to_recordset(portions->'leftovers') as w("date" date) where w."date" = d.planned_on
      );
  update public.planned_dishes d set eating_servings = w.servings
    from jsonb_to_recordset(portions->'leftovers') as w("date" date, servings integer)
    where d.user_id = me and d.leftovers_of = dish.id and d.planned_on = w."date"
      and d.eating_servings <> w.servings
      and not exists (select from public.leftover_uses u where u.user_id = me and u.planned_dish_id = d.id);
  insert into public.planned_dishes (user_id, planned_on, meal, recipe_id, eating_servings, leftovers_of)
    select me, w."date", dish.meal, dish.recipe_id, w.servings, dish.id
    from jsonb_to_recordset(portions->'leftovers') as w("date" date, servings integer)
    where not exists (
      select from public.planned_dishes d
        where d.user_id = me and d.leftovers_of = dish.id and d.planned_on = w."date"
          and not exists (select from public.leftover_uses u where u.user_id = me and u.planned_dish_id = d.id)
    );

  -- Til slutt, for `preparations_guard` teller restene som er lagt på dager.
  if cooked.id is null then
    update public.planned_dishes
      set servings = (portions->>'servings')::integer, eating_servings = (portions->>'eating')::integer
      where user_id = me and id = dish.id;
  else
    update public.preparations
      set made_servings = (portions->>'servings')::integer, eaten_servings = (portions->>'eating')::integer
      where user_id = me and id = cooked.id;
  end if;
end $$;

do $$
declare
  grantee text;
begin
  revoke all on function set_dish_portions(jsonb, jsonb) from public;
  if to_regrole('anon') is not null then
    revoke all on function set_dish_portions(jsonb, jsonb) from anon;
  end if;
  revoke all on leftover_uses from public;
  foreach grantee in array array['anon', 'authenticated'] loop
    if to_regrole(grantee) is not null then execute format('revoke all on leftover_uses from %I', grantee); end if;
  end loop;
  if to_regrole('service_role') is not null then
    grant select, insert, update, delete on leftover_uses to service_role;
  end if;
  if to_regprocedure('auth.uid()') is null then
    raise notice 'auth.uid() finnes ikke (vanlig Postgres). Hopper over tilgangen for brukerne.';
    return;
  end if;
  drop policy if exists leftover_uses_own on leftover_uses;
  create policy leftover_uses_own on leftover_uses for all to authenticated
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  grant select, insert, delete on leftover_uses to authenticated;
  grant update (servings, eating_servings) on planned_dishes to authenticated;
  grant update (made_servings, eaten_servings) on preparations to authenticated;
  grant execute on function set_dish_portions(jsonb, jsonb) to authenticated;
end $$;
