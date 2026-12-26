-- #683: hvor godt matvaren næringstallene kommer fra, passer ingrediensen – og rett kategori på fire
-- ingredienser fra pilot B.
--
-- `nutrition_match` er «same_food» (samme matvare) eller «proxy» (stedfortreder, lavere sikkerhet).
-- Standardverdiene er det som gjaldt før: et lån er en stedfortreder, en hentet rad er samme matvare.
-- Kjøres MOT DEV via GitHub Actions. Bare utvidelser: koden som kjører fra før, leser og skriver som den
-- gjorde. Kan kjøres flere ganger.

-- 1) Datalån.
alter table ingredient_data_borrows
  add column if not exists nutrition_match text not null default 'proxy';
alter table ingredient_data_borrows
  drop constraint if exists ingredient_data_borrows_nutrition_match_vocab;
alter table ingredient_data_borrows
  add constraint ingredient_data_borrows_nutrition_match_vocab
  check (nutrition_match in ('same_food', 'proxy'));

create or replace function upsert_ingredient_data_borrow(borrow jsonb)
returns void
language plpgsql
security invoker
as $$
begin
  insert into ingredient_data_borrows (
    ingredient_id, nutrition_from_id, density_from_id, nutrition_match, rationale, created_at, updated_at
  )
  values (
    borrow->>'ingredientId',
    case when borrow ? 'nutritionFromId' then borrow->>'nutritionFromId' else null end,
    case when borrow ? 'densityFromId' then borrow->>'densityFromId' else null end,
    coalesce(borrow->>'nutritionMatch', 'proxy'),
    borrow->>'rationale',
    now(),
    now()
  )
  on conflict (ingredient_id) do update set
    nutrition_from_id = excluded.nutrition_from_id,
    density_from_id   = excluded.density_from_id,
    nutrition_match   = excluded.nutrition_match,
    rationale         = excluded.rationale,
    updated_at        = now();
end;
$$;

-- 2) Versjonerte rader fra Matvaretabellen.
alter table ingredient_nutrition_snapshots
  add column if not exists nutrition_match text not null default 'same_food';
alter table ingredient_nutrition_snapshots
  drop constraint if exists ingredient_nutrition_snapshots_nutrition_match_vocab;
alter table ingredient_nutrition_snapshots
  add constraint ingredient_nutrition_snapshots_nutrition_match_vocab
  check (nutrition_match in ('same_food', 'proxy'));

-- Visningen er `select *`, som Postgres låser til kolonnene som fantes da den ble laget.
create or replace view ingredient_nutrition_snapshots_current
  with (security_invoker = true) as
  select distinct on (ingredient_id) *
    from ingredient_nutrition_snapshots
   where retracted_at is null
   order by ingredient_id, created_at desc, id desc;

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
    origin, lookup_key, nutrition_match, rationale, created_by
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
    coalesce(snapshot->>'nutritionMatch', 'same_food'),
    snapshot->>'rationale',
    snapshot->>'createdBy'
  )
  returning id into new_id;
  return new_id;
end;
$$;

-- 3) To kontrollerte fyllinger der begrunnelsen alt sier hvilken type det er, men lagringen ikke kunne.
-- Pasta låner fra lasagneplater: samme matvare i Matvaretabellen (05.016).
update ingredient_data_borrows
   set nutrition_match = 'same_food', updated_at = now()
 where ingredient_id = 'ing-pasta'
   and nutrition_from_id = 'ing-mvt-lasagneplater'
   and nutrition_match <> 'same_food';

-- Italiensk krydder bruker tørket oregano (06.163), «Stedfortreder» i begrunnelsen. Rader endres aldri,
-- så dette er en ny versjon med samme rådata.
insert into ingredient_nutrition_snapshots (
  ingredient_id, ingredient_name, source_record_id, food_id, food_name, snapshot_row, source_codes,
  origin, lookup_key, nutrition_match, rationale, created_by
)
select ingredient_id, ingredient_name, source_record_id, food_id, food_name, snapshot_row, source_codes,
       origin, lookup_key, 'proxy', rationale, 'migrasjon 20261226170000 (#683)'
  from ingredient_nutrition_snapshots_current
 where ingredient_id = 'ing-italiensk-krydder'
   and food_id = '06.163'
   and nutrition_match = 'same_food';

-- 4) Kategorien pipelinen gjettet, var «annet». Søtningsmidlene står sammen med sukker og melis. Har en
-- redaktør alt rettet navn eller kategori, røres ingenting.
insert into ingredient_display_overrides (ingredient_id, category) values
  ('ing-dijonsennep', 'sauser_smakstilsetninger'),
  ('ing-brunt-sukker', 'tørrvarer_bakevarer'),
  ('ing-lonnesirup', 'tørrvarer_bakevarer'),
  ('ing-mvt-honning', 'tørrvarer_bakevarer')
on conflict (ingredient_id) do nothing;
