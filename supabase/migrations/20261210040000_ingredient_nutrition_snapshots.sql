-- Versjonerte, uforanderlige næringsrader fra Matvaretabellen per ingrediens (ADR 0185, ADR 0177 pkt. 1).
-- Når en ingrediens mangler næring og ingen korpus-ingrediens egner seg for datalån, henter koden én
-- matvare live fra Matvaretabellens åpne API og lagrer rådataen her. Næringsbevisene bygges av koden fra
-- rådataen med samme mapping som korpuset i repoet; agenten velger bare matvarekoden.
--
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml). Ingen tilkobling fra repoet.
--
-- Regler (som for prisrader, ADR 0179):
--  * En rad endres aldri. En ny henting er en NY rad; gjeldende = nyeste ikke-tilbaketrukne.
--  * Den eneste lovlige endringen er å trekke en rad tilbake ÉN gang (retracted_at/retracted_reason fra
--    null til verdi), f.eks. når uavhengig kontroll underkjenner en agentfylling. Sletting er forbudt.
--  * RLS på uten policyer: bare serveren (service_role) leser og skriver.

create table if not exists ingredient_nutrition_snapshots (
  id                uuid primary key default gen_random_uuid(),
  ingredient_id     text not null check (length(ingredient_id) between 1 and 200),
  ingredient_name   text not null check (length(ingredient_name) between 1 and 200),
  source_record_id  text not null check (source_record_id = 'src-matvaretabellen'),
  food_id           text not null check (food_id ~ '^[0-9A-Za-z][0-9A-Za-z.-]{0,30}$'),
  food_name         text not null check (length(food_name) between 1 and 500),
  snapshot_row      jsonb not null check (jsonb_typeof(snapshot_row) = 'object'),
  source_codes      jsonb not null check (jsonb_typeof(source_codes) = 'object'),
  origin            text not null check (origin in ('agent')),
  lookup_key        text not null check (length(lookup_key) between 1 and 100),
  rationale         text not null check (length(rationale) between 1 and 2000),
  created_by        text not null check (length(created_by) between 1 and 200),
  created_at        timestamptz not null default now(),
  retracted_at      timestamptz,
  retracted_reason  text,
  constraint ingredient_nutrition_snapshots_food_matches_row
    check (snapshot_row -> 'raw' ->> 'foodId' = food_id),
  constraint ingredient_nutrition_snapshots_retraction
    check ((retracted_at is null) = (retracted_reason is null))
);
alter table ingredient_nutrition_snapshots enable row level security;

create index if not exists ingredient_nutrition_snapshots_current_idx
  on ingredient_nutrition_snapshots (ingredient_id, created_at desc)
  where retracted_at is null;

-- Gjeldende rad per ingrediens: nyeste som ikke er trukket tilbake (likt tidspunkt avgjøres på id).
create or replace view ingredient_nutrition_snapshots_current
  with (security_invoker = true) as
  select distinct on (ingredient_id) *
    from ingredient_nutrition_snapshots
   where retracted_at is null
   order by ingredient_id, created_at desc, id desc;
revoke all on ingredient_nutrition_snapshots_current from public, anon, authenticated;
grant select on ingredient_nutrition_snapshots_current to service_role;

-- Uforanderlighet håndheves i databasen, ikke bare i koden.
create or replace function ingredient_nutrition_snapshots_guard()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Næringsrader kan ikke slettes; trekk dem tilbake i stedet.';
  end if;
  if old.retracted_at is not null then
    raise exception 'Næringsraden er allerede trukket tilbake og kan ikke endres.';
  end if;
  if (to_jsonb(new) - 'retracted_at' - 'retracted_reason')
     is distinct from (to_jsonb(old) - 'retracted_at' - 'retracted_reason') then
    raise exception 'Næringsrader kan ikke endres; legg inn en ny versjon.';
  end if;
  return new;
end;
$$;

drop trigger if exists ingredient_nutrition_snapshots_immutable on ingredient_nutrition_snapshots;
create trigger ingredient_nutrition_snapshots_immutable
  before update or delete on ingredient_nutrition_snapshots
  for each row execute function ingredient_nutrition_snapshots_guard();

-- Legger inn én ny rad. `snapshot` er en validert NewIngredientNutritionSnapshot (camelCase jsonb;
-- repository-laget validerer mot Zod før kallet). Returnerer den nye radens id.
create or replace function insert_ingredient_nutrition_snapshot(snapshot jsonb)
returns uuid
language plpgsql
security invoker
as $$
declare
  new_id uuid;
begin
  insert into ingredient_nutrition_snapshots (
    ingredient_id, ingredient_name, source_record_id, food_id, food_name, snapshot_row, source_codes,
    origin, lookup_key, rationale, created_by
  ) values (
    snapshot->>'ingredientId',
    snapshot->>'ingredientName',
    snapshot->>'sourceRecordId',
    snapshot->>'foodId',
    snapshot->>'foodName',
    snapshot->'row',
    snapshot->'sourceCodes',
    snapshot->>'origin',
    snapshot->>'lookupKey',
    snapshot->>'rationale',
    snapshot->>'createdBy'
  )
  returning id into new_id;
  return new_id;
end;
$$;

-- Trekker én rad tilbake. Returnerer true bare når raden fantes og ikke allerede var trukket tilbake.
create or replace function retract_ingredient_nutrition_snapshot(p_id uuid, p_reason text)
returns boolean
language plpgsql
security invoker
as $$
declare
  changed integer;
begin
  update ingredient_nutrition_snapshots
     set retracted_at = now(), retracted_reason = p_reason
   where id = p_id and retracted_at is null;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

revoke execute on function insert_ingredient_nutrition_snapshot(jsonb) from public, anon, authenticated;
grant execute on function insert_ingredient_nutrition_snapshot(jsonb) to service_role;
revoke execute on function retract_ingredient_nutrition_snapshot(uuid, text) from public, anon, authenticated;
grant execute on function retract_ingredient_nutrition_snapshot(uuid, text) to service_role;
revoke execute on function ingredient_nutrition_snapshots_guard() from public, anon, authenticated;
