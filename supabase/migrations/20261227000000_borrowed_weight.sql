-- ADR 0184 pkt. 15 (#723): en ingrediens uten vekt per volum eller stykk i en godkjent kilde kan låne den fra
-- en lignende matvare i Matvaretabellen (repo-eiers regel 64783367, 2026-12-26). Lånet er en vanlig,
-- uforanderlig Matvaretabellen-rad (ADR 0185) som bare brukes til vekten, aldri til næring.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml), ETTER at Vercel har rullet ut
-- koden: eldre kode kjenner verken `used_for` (og ville lest en lånt vekt som næring) eller `borrow_weight`.

-- 1) Hva raden brukes til. Eksisterende rader er næring.
alter table ingredient_nutrition_snapshots
  add column if not exists used_for text not null default 'nutrition';
alter table ingredient_nutrition_snapshots
  drop constraint if exists ingredient_nutrition_snapshots_used_for_vocab;
alter table ingredient_nutrition_snapshots
  add constraint ingredient_nutrition_snapshots_used_for_vocab
  check (used_for in ('nutrition', 'volume_weight', 'piece_weight')) not valid;
alter table ingredient_nutrition_snapshots
  drop constraint if exists ingredient_nutrition_snapshots_weight_is_stand_in;
alter table ingredient_nutrition_snapshots
  add constraint ingredient_nutrition_snapshots_weight_is_stand_in
  check (used_for = 'nutrition' or nutrition_match = 'proxy');

-- 2) Én gjeldende rad per ingrediens og bruk, så en lånt vekt aldri erstatter en næringsrad.
create or replace view ingredient_nutrition_snapshots_current
  with (security_invoker = true) as
  select distinct on (ingredient_id, used_for) *
    from ingredient_nutrition_snapshots
   where retracted_at is null
   order by ingredient_id, used_for, created_at desc, id desc;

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
    origin, lookup_key, nutrition_match, used_for, rationale, created_by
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
    coalesce(snapshot->>'usedFor', 'nutrition'),
    snapshot->>'rationale',
    snapshot->>'createdBy'
  )
  returning id into new_id;
  return new_id;
end;
$$;

-- 3) Tillatelsen, sist: først når lagringen over er på plass. Bundet til id, status decided og valgt svar 0,
-- og bare når valget ikke har grants fra før (idempotent). Svarteksten tolkes aldri.
--   64783367 «Kan vi låne vekt fra en lignende matvare når kilden vår mangler den?» → «Ja, merket som lånt»
update agent_clarifications
set options = jsonb_set(options, '{0,grants}', '["borrow_weight"]'::jsonb),
    updated_at = now()
where id = '64783367-0717-43c8-be17-6f11618b8df8'
  and status = 'decided'
  and chosen_option = 0
  and not (options -> 0 ? 'grants');

-- Kodeendringen regelen viser til, er gjort. Resten av svaret er uendret.
update agent_clarifications
set answer = replace(answer, ' Krever en kodeendring hos Dev.', ''),
    updated_at = now()
where id = '64783367-0717-43c8-be17-6f11618b8df8'
  and status = 'decided'
  and chosen_option = 0
  and answer like '% Krever en kodeendring hos Dev.%';
