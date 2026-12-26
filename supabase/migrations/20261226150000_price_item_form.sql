-- #645: om butikkvaren bak en pris er hel (med skall, stein o.l.) eller renset.
--
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml). Kan kjøres flere ganger.
-- Bare utvidelser: koden før denne migrasjonen virker uendret etter den. Prisene lagres fortsatt slik
-- butikken oppgir dem; koden regner om til pris per spiselig kilo når de brukes.

-- 1) Merket på hovedvaren og på varene i hver ende av «typisk spenn». Tomt = ukjent.
alter table ingredient_price_snapshots
  add column if not exists item_form text,
  add column if not exists low_item_form text,
  add column if not exists high_item_form text,
  -- Fra #640. Tas med her også, så rekkefølgen på de to migrasjonene ikke betyr noe for funksjonen under.
  add column if not exists source_price_date timestamptz,
  add column if not exists source_store_count integer;
alter table ingredient_price_snapshots
  drop constraint if exists ingredient_price_snapshots_item_form_check;
alter table ingredient_price_snapshots
  add constraint ingredient_price_snapshots_item_form_check
  check (
    item_form in ('whole', 'edible')
    and low_item_form in ('whole', 'edible')
    and high_item_form in ('whole', 'edible')
  ) not valid;

-- 2) Spennet sorteres på pris per spiselig kilo. En renset vare kan da være den dyreste i butikken og
--    likevel ligge lavest, så butikkprisene trenger ikke stå i rekkefølge. Begge ender må fortsatt finnes.
alter table ingredient_price_snapshots
  drop constraint if exists ingredient_price_snapshots_band;
alter table ingredient_price_snapshots
  add constraint ingredient_price_snapshots_band
  check ((nok_per_kg_low is null) = (nok_per_kg_high is null)) not valid;

-- 3) Viewet lister kolonnene fra da det ble laget, og funksjonen de den kjenner: begge lages på nytt.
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
    source_price_date, source_store_count, item_form, low_item_form, high_item_form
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
    (snapshot->>'sourceStoreCount')::integer,
    snapshot->>'itemForm',
    snapshot->>'lowItemForm',
    snapshot->>'highItemForm'
  )
  returning id into new_id;
  return new_id;
end;
$$;
revoke execute on function insert_ingredient_price_snapshot(jsonb) from public, anon, authenticated;
grant execute on function insert_ingredient_price_snapshot(jsonb) to service_role;
