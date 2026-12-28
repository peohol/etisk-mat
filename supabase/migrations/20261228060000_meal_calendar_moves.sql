-- Måltidskalenderen, leveranse 2 «Hverdagen endrer seg» (docs/plans/maltidsplanlegging-teknisk.md), første del: en
-- planlagt rett kan flyttes, byttes ut og låses. Additivt.

alter table planned_dishes add column if not exists locked boolean not null default false;

-- Reglene håndheves her, så de gjelder for alle veier inn. En laget rett er historikk til registreringen angres, og en
-- låst rett ligger til den låses opp.
create or replace function planned_dishes_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select from public.preparations where planned_dish_id = old.id and user_id = old.user_id) then
    raise exception 'Retten er laget' using errcode = 'object_not_in_prerequisite_state';
  end if;
  if old.locked and (new.planned_on, new.recipe_id) is distinct from (old.planned_on, old.recipe_id) then
    raise exception 'Retten er låst' using errcode = 'object_not_in_prerequisite_state';
  end if;
  return new;
end $$;
drop trigger if exists planned_dishes_guard on planned_dishes;
create trigger planned_dishes_guard before update on planned_dishes
  for each row execute function planned_dishes_guard();

-- Flytter én rett, eller lar to bytte dag. Alt eller ingenting: stemmer ikke dagen og oppskriften
-- brukeren så, endres ingen av dem.
create or replace function rearrange_planned_dishes(moves jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  moved integer;
begin
  update public.planned_dishes d set planned_on = m."to"
    from jsonb_to_recordset(moves) as m(id uuid, "recipeId" text, "from" date, "to" date)
    where d.id = m.id and d.recipe_id = m."recipeId" and d.planned_on = m."from"
      and d.user_id = (select auth.uid());
  get diagnostics moved = row_count;
  if moved <> jsonb_array_length(moves) then
    raise exception 'Kalenderen er endret' using errcode = 'no_data_found';
  end if;
end $$;

do $$
begin
  revoke all on function rearrange_planned_dishes(jsonb) from public;
  if to_regrole('anon') is not null then
    revoke all on function rearrange_planned_dishes(jsonb) from anon;
  end if;
  if to_regprocedure('auth.uid()') is null then
    raise notice 'auth.uid() finnes ikke (vanlig Postgres). Hopper over tilgangen for brukerne.';
    return;
  end if;
  -- Bare disse kolonnene. Eieren og måltidet kan aldri endres.
  grant update (planned_on, recipe_id, locked) on planned_dishes to authenticated;
  grant execute on function rearrange_planned_dishes(jsonb) to authenticated;
end $$;
