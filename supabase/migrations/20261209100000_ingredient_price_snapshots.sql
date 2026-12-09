-- Versjonerte, uforanderlige prisrader per ingrediens (ADR 0177, pris). Nyinnhentede Kassalapp-priser
-- lagres her i stedet for i den committede fixturen; skåringen leser gjeldende rad per ingrediens og
-- faller tilbake til fixturen der det ikke finnes noen.
--
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml). Ingen tilkobling fra repoet.
--
-- Regler:
--  * En rad endres aldri. En ny pris er en NY rad (ny versjon); gjeldende = nyeste ikke-tilbaketrukne.
--  * Den eneste lovlige endringen er å trekke en rad tilbake ÉN gang (retracted_at/retracted_reason fra
--    null til verdi), f.eks. når uavhengig kontroll underkjenner en agentfylling. Sletting er forbudt.
--  * Tallene er alltid regnet ut av kode fra verifiserte Kassalapp-produktdata (prinsipp 9).
--  * RLS på uten policyer: bare serveren (service_role) leser og skriver.

create table if not exists ingredient_price_snapshots (
  id                uuid primary key default gen_random_uuid(),
  ingredient_id     text not null check (length(ingredient_id) between 1 and 200),
  source_record_id  text not null check (source_record_id = 'src-kassalapp'),
  ean               text,
  product_name      text not null check (length(product_name) between 1 and 500),
  store             text,
  nok_per_kg        numeric not null check (nok_per_kg > 0),
  nok_per_kg_low    numeric check (nok_per_kg_low > 0),
  nok_per_kg_high   numeric check (nok_per_kg_high > 0),
  band_sample_size  integer check (band_sample_size >= 0),
  currency          text not null default 'NOK' check (currency = 'NOK'),
  source_price      numeric,
  package_weight    numeric not null check (package_weight > 0),
  package_unit      text not null,
  weight_source     text not null check (weight_source in ('field', 'name')),
  basis             text not null check (basis in ('weight', 'volume', 'piece')),
  url               text,
  retrieved_at      timestamptz not null,
  origin            text not null check (origin in ('agent', 'import')),
  lookup_key        text not null check (length(lookup_key) between 1 and 500),
  rationale         text not null check (length(rationale) between 1 and 2000),
  created_by        text not null check (length(created_by) between 1 and 200),
  created_at        timestamptz not null default now(),
  retracted_at      timestamptz,
  retracted_reason  text,
  constraint ingredient_price_snapshots_band
    check (
      (nok_per_kg_low is null and nok_per_kg_high is null)
      or (nok_per_kg_low is not null and nok_per_kg_high is not null
          and nok_per_kg_low <= nok_per_kg and nok_per_kg <= nok_per_kg_high)
    ),
  constraint ingredient_price_snapshots_retraction
    check ((retracted_at is null) = (retracted_reason is null))
);
alter table ingredient_price_snapshots enable row level security;

create index if not exists ingredient_price_snapshots_current_idx
  on ingredient_price_snapshots (ingredient_id, created_at desc)
  where retracted_at is null;

-- Gjeldende pris per ingrediens: nyeste rad som ikke er trukket tilbake (likt tidspunkt avgjøres på id).
-- Lesing går hit i stedet for gjennom hele historikken, som vokser for alltid og ellers ville blitt kuttet
-- av PostgREST-grensen. security_invoker gjør at tabellens RLS også gjelder viewet.
create or replace view ingredient_price_snapshots_current
  with (security_invoker = true) as
  select distinct on (ingredient_id) *
    from ingredient_price_snapshots
   where retracted_at is null
   order by ingredient_id, created_at desc, id desc;
revoke all on ingredient_price_snapshots_current from public, anon, authenticated;
grant select on ingredient_price_snapshots_current to service_role;

-- Uforanderlighet håndheves i databasen, ikke bare i koden.
create or replace function ingredient_price_snapshots_guard()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Prisrader kan ikke slettes; trekk dem tilbake i stedet.';
  end if;
  if old.retracted_at is not null then
    raise exception 'Prisraden er allerede trukket tilbake og kan ikke endres.';
  end if;
  if (to_jsonb(new) - 'retracted_at' - 'retracted_reason')
     is distinct from (to_jsonb(old) - 'retracted_at' - 'retracted_reason') then
    raise exception 'Prisrader kan ikke endres; legg inn en ny versjon.';
  end if;
  return new;
end;
$$;

drop trigger if exists ingredient_price_snapshots_immutable on ingredient_price_snapshots;
create trigger ingredient_price_snapshots_immutable
  before update or delete on ingredient_price_snapshots
  for each row execute function ingredient_price_snapshots_guard();

-- Legger inn én ny prisversjon. `snapshot` er en validert NewIngredientPriceSnapshot (camelCase jsonb;
-- repository-laget validerer mot Zod før kallet). Returnerer den nye radens id.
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
    weight_source, basis, url, retrieved_at, origin, lookup_key, rationale, created_by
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
    snapshot->>'createdBy'
  )
  returning id into new_id;
  return new_id;
end;
$$;

-- Trekker én rad tilbake. Returnerer true bare når raden fantes og ikke allerede var trukket tilbake.
create or replace function retract_ingredient_price_snapshot(p_id uuid, p_reason text)
returns boolean
language plpgsql
security invoker
as $$
declare
  changed integer;
begin
  update ingredient_price_snapshots
     set retracted_at = now(), retracted_reason = p_reason
   where id = p_id and retracted_at is null;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

revoke execute on function insert_ingredient_price_snapshot(jsonb) from public, anon, authenticated;
grant execute on function insert_ingredient_price_snapshot(jsonb) to service_role;
revoke execute on function retract_ingredient_price_snapshot(uuid, text) from public, anon, authenticated;
grant execute on function retract_ingredient_price_snapshot(uuid, text) to service_role;
revoke execute on function ingredient_price_snapshots_guard() from public, anon, authenticated;
