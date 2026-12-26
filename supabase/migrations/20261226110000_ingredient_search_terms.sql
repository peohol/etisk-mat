-- #638: butikkenes ord for en ingrediens, og søkeordet en pris ble funnet med.
--
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml). Kan kjøres flere ganger.
-- Bare utvidelser: koden før denne migrasjonen virker uendret etter den.

-- 1) Søkeord som bare brukes i prissøket. Ekte synonymer ligger i ingredient_aliases, som også brukes når
--    oppskrifter og nye ingredienser kobles til eksisterende. Tabellene er skilt, så et søkeord aldri
--    kan bli brukt som synonym.
create table if not exists ingredient_search_terms (
  id             uuid primary key default gen_random_uuid(),
  ingredient_id  uuid not null references ingredients (id) on delete cascade,
  term           text not null check (length(btrim(term)) between 2 and 100),
  created_by     text not null check (length(created_by) between 1 and 200),
  created_at     timestamptz not null default now()
);
alter table ingredient_search_terms enable row level security;
-- Serveren leser bare. Ordene legges inn med gjennomgåtte migrasjoner.
revoke all on ingredient_search_terms from public, anon, authenticated, service_role;
grant select on ingredient_search_terms to service_role;

create unique index if not exists ingredient_search_terms_ingredient_term_key
  on ingredient_search_terms (ingredient_id, lower(term));

-- 2) Søkeordet som førte til varen, på prisversjonen.
alter table ingredient_price_snapshots
  add column if not exists search_term text;
alter table ingredient_price_snapshots
  drop constraint if exists ingredient_price_snapshots_search_term_check;
alter table ingredient_price_snapshots
  add constraint ingredient_price_snapshots_search_term_check
  check (length(search_term) between 1 and 100) not valid;

-- Viewet lister kolonnene fra da det ble laget, så den nye kommer først med når det lages på nytt.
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
    weight_source, basis, url, retrieved_at, origin, lookup_key, rationale, created_by, search_term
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
    snapshot->>'searchTerm'
  )
  returning id into new_id;
  return new_id;
end;
$$;
revoke execute on function insert_ingredient_price_snapshot(jsonb) from public, anon, authenticated;
grant execute on function insert_ingredient_price_snapshot(jsonb) to service_role;
