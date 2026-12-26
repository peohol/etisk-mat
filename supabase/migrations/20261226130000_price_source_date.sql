-- #640: når kilden sist så prisen i butikken, og hvor mange butikker prisen er valgt blant.
--
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml). Kan kjøres flere ganger.
-- Bare utvidelser: eldre rader får null (ukjent), og koden før denne migrasjonen virker uendret.

alter table ingredient_price_snapshots
  add column if not exists source_price_date timestamptz,
  add column if not exists source_store_count integer;
alter table ingredient_price_snapshots
  drop constraint if exists ingredient_price_snapshots_source_store_count_check;
alter table ingredient_price_snapshots
  add constraint ingredient_price_snapshots_source_store_count_check
  check (source_store_count > 0) not valid;

-- Viewet lister kolonnene fra da det ble laget, så de nye kommer først med når det lages på nytt.
create or replace view ingredient_price_snapshots_current
  with (security_invoker = true) as
  select distinct on (ingredient_id) *
    from ingredient_price_snapshots
   where retracted_at is null
   order by ingredient_id, created_at desc, id desc;

create or replace function insert_ingredient_price_snapshot(snapshot jsonb)
returns uuid
language plpgsql
security invoker
as $$
declare
  new_id uuid;
begin
  insert into ingredient_price_snapshots (
    ingredient_id, source_record_id, ean, product_name, store, nok_per_kg, nok_per_kg_low,
    nok_per_kg_high, band_sample_size, currency, source_price, package_weight, package_unit,
    weight_source, basis, url, retrieved_at, origin, lookup_key, rationale, created_by, search_term,
    source_price_date, source_store_count
  ) values (
    snapshot->>'ingredientId',
    snapshot->>'sourceRecordId',
    snapshot->>'ean',
    snapshot->>'productName',
    snapshot->>'store',
    (snapshot->>'nokPerKg')::numeric,
    (snapshot->>'nokPerKgLow')::numeric,
    (snapshot->>'nokPerKgHigh')::numeric,
    (snapshot->>'bandSampleSize')::integer,
    coalesce(snapshot->>'currency', 'NOK'),
    (snapshot->>'sourcePrice')::numeric,
    (snapshot->>'packageWeight')::numeric,
    snapshot->>'packageUnit',
    snapshot->>'weightSource',
    snapshot->>'basis',
    snapshot->>'url',
    (snapshot->>'retrievedAt')::timestamptz,
    snapshot->>'origin',
    snapshot->>'lookupKey',
    snapshot->>'rationale',
    snapshot->>'createdBy',
    snapshot->>'searchTerm',
    (snapshot->>'sourcePriceDate')::timestamptz,
    (snapshot->>'sourceStoreCount')::integer
  )
  returning id into new_id;
  return new_id;
end;
$$;
revoke execute on function insert_ingredient_price_snapshot(jsonb) from public, anon, authenticated;
grant execute on function insert_ingredient_price_snapshot(jsonb) to service_role;
