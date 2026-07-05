-- Admin-redigerbare MATVAREKATEGORIER for ingrediensoversikten (innholdsfortegnelse + gruppering).
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml). Ingen tilkobling fra repoet.
--
-- Bakgrunn og hvorfor et eget lag: `IngredientCategory` (14-verdis enum i packages/domain) er en
-- SEMANTISK kategori som driver deterministisk skåring (dyrevelferd/etikk/helse-matgruppe – se
-- packages/scoring). Den kan derfor IKKE gjøres fritt redigerbar av en innholdsredaktør uten å endre
-- skårene (prinsipp 9). Disse tabellene er et RENT PRESENTASJONSLAG: admin kan gi nytt navn, endre
-- rekkefølge, opprette/slette kategorier og styre hvilke ingredienser som vises under hvilken kategori
-- – uten å røre den semantiske kategorien eller noe deterministisk tall. Samme «DB vinner, seed som
-- fallback»-mønster som datalån (ADR 0130/0131) og visningsoverlegg (ADR 0152).
--
-- `food_categories`:
--   * `semantic_key` binder en kategori til en semantisk grovkategori og gir STANDARDPLASSERINGEN for
--     ingredienser i den grovkategorien. Kun de 14 seed-kategoriene har den (unik når satt). Hold
--     vokabularet i synk med packages/domain/src/ingredient.ts.
--   * `is_protected` er sann for KUN «Annet» – fallback-kategorien som aldri kan slettes.
-- `ingredient_category_placements`: eksplisitt plassering av ÉN ingrediens i ÉN kategori (admin dro den
--   dit), overstyrer standardplasseringen. `ingredient_id` er ingrediens-id-en slik den vises i
--   oversikten (korpus-/utkast-id på fixture-form, f.eks. "ing-mvt-melk", eller DB-id) – samme id-rom
--   som visningsoverlegget (ADR 0152), derfor `text` og bevisst INGEN FK til `ingredients`.
--
-- RLS er aktivert UTEN policyer (server-only via service_role), konsistent med øvrige admin-tabeller.

create table if not exists food_categories (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  sort_order         integer not null,
  agent_instructions text,
  semantic_key       text,
  is_protected       boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  -- Tomt navn er ikke lov (samme som domeneskjemaets `min(1)`).
  constraint food_categories_name_nonblank
    check (length(btrim(name)) > 0),
  -- Bundet til IngredientCategory-vokabularet. Hold i synk med packages/domain/src/ingredient.ts.
  constraint food_categories_semantic_key_vocab
    check (semantic_key is null or semantic_key in (
      'korn', 'grønnsak', 'frukt', 'belgfrukt', 'nøtter_frø', 'meieri', 'kjøtt',
      'fisk_skalldyr', 'egg', 'fett_olje', 'krydder_urter', 'sauser_smakstilsetninger',
      'tørrvarer_bakevarer', 'annet'
    ))
);
alter table food_categories enable row level security;

-- Én kategori per semantisk grovkategori (standardplasseringen er entydig).
create unique index if not exists food_categories_semantic_key_uniq
  on food_categories (semantic_key)
  where semantic_key is not null;

create table if not exists ingredient_category_placements (
  ingredient_id    text primary key,
  food_category_id uuid not null references food_categories (id) on delete cascade,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
alter table ingredient_category_placements enable row level security;

create index if not exists ingredient_category_placements_category_idx
  on ingredient_category_placements (food_category_id);

-- Idempotent: sørg for at allerede-opprettede tabeller også får defaultene.
alter table food_categories alter column created_at set default now();
alter table food_categories alter column updated_at set default now();
alter table ingredient_category_placements alter column created_at set default now();
alter table ingredient_category_placements alter column updated_at set default now();

-- ── Seed: de 14 standardkategoriene (speiler IngredientCategory-enum-en) ──────────────────────────
-- Idempotent per `semantic_key`: kjøres migrasjonen på nytt legges ingenting til på nytt, og admin-
-- endringer (navn/rekkefølge) bevares.
insert into food_categories (name, sort_order, semantic_key, is_protected)
select v.name, v.sort_order, v.semantic_key, v.is_protected
from (values
  ('Korn', 0, 'korn', false),
  ('Grønnsak', 1, 'grønnsak', false),
  ('Frukt', 2, 'frukt', false),
  ('Belgfrukt', 3, 'belgfrukt', false),
  ('Nøtter og frø', 4, 'nøtter_frø', false),
  ('Meieri', 5, 'meieri', false),
  ('Kjøtt', 6, 'kjøtt', false),
  ('Fisk og skalldyr', 7, 'fisk_skalldyr', false),
  ('Egg', 8, 'egg', false),
  ('Fett og olje', 9, 'fett_olje', false),
  ('Krydder og urter', 10, 'krydder_urter', false),
  ('Sauser, pastaer, smakstilsetninger og væsker', 11, 'sauser_smakstilsetninger', false),
  ('Tørrvarer og bakevarer', 12, 'tørrvarer_bakevarer', false),
  ('Annet', 13, 'annet', true)
) as v(name, sort_order, semantic_key, is_protected)
where not exists (
  select 1 from food_categories fc where fc.semantic_key = v.semantic_key
);

-- ── Atomiske RPC-er (service_role) ───────────────────────────────────────────────────────────────
-- Alle SECURITY INVOKER; EXECUTE gis kun til service_role. Web-laget kaller via service-role-klienten.

-- Opprett en ny kategori nederst (høyeste sort_order + 1). Returnerer den nye raden så klienten får id.
create or replace function create_food_category(p_name text)
returns food_categories
language plpgsql
security invoker
as $$
declare
  v_row food_categories;
begin
  insert into food_categories (name, sort_order, is_protected)
  values (
    btrim(p_name),
    coalesce((select max(sort_order) + 1 from food_categories), 0),
    false
  )
  returning * into v_row;
  return v_row;
end;
$$;

-- Gi en kategori nytt navn.
create or replace function rename_food_category(p_id uuid, p_name text)
returns void
language plpgsql
security invoker
as $$
begin
  update food_categories set name = btrim(p_name), updated_at = now() where id = p_id;
end;
$$;

-- Sett rekkefølgen: `sort_order` = posisjonen i `p_ids` (0-indeksert). Kategorier utenfor lista er urørt.
create or replace function reorder_food_categories(p_ids uuid[])
returns void
language plpgsql
security invoker
as $$
begin
  update food_categories fc
    set sort_order = idx.ord, updated_at = now()
    from (
      select u.id, (u.ord - 1)::integer as ord
      from unnest(p_ids) with ordinality as u(id, ord)
    ) idx
    where fc.id = idx.id;
end;
$$;

-- Sett/tøm fritekst-instruksen til agenter for én kategori (tom streng lagres som NULL).
create or replace function set_food_category_agent_instructions(p_id uuid, p_instructions text)
returns void
language plpgsql
security invoker
as $$
begin
  update food_categories
    set agent_instructions = nullif(btrim(coalesce(p_instructions, '')), ''),
        updated_at = now()
    where id = p_id;
end;
$$;

-- Slett en kategori. «Annet» (beskyttet) kan aldri slettes. Alle ingredienser som er eksplisitt plassert
-- i kategorien flyttes til «Annet» FØR sletting (semantisk-standardplasserte faller automatisk til
-- «Annet» siden ingen kategori lenger matcher grovkategorien).
create or replace function delete_food_category(p_id uuid)
returns void
language plpgsql
security invoker
as $$
declare
  v_annet uuid;
begin
  if exists (select 1 from food_categories where id = p_id and is_protected) then
    raise exception 'Kategorien «Annet» kan ikke slettes.';
  end if;
  select id into v_annet from food_categories where is_protected limit 1;
  if v_annet is null then
    raise exception 'Fant ingen «Annet»-kategori å flytte ingrediensene til.';
  end if;
  update ingredient_category_placements
    set food_category_id = v_annet, updated_at = now()
    where food_category_id = p_id;
  delete from food_categories where id = p_id;
end;
$$;

-- Upsert av ÉN eksplisitt plassering (samtidighetstrygt – én rad, ingen les-endre-skriv).
create or replace function set_ingredient_category_placement(p_ingredient_id text, p_food_category_id uuid)
returns void
language plpgsql
security invoker
as $$
begin
  insert into ingredient_category_placements (ingredient_id, food_category_id, created_at, updated_at)
  values (p_ingredient_id, p_food_category_id, now(), now())
  on conflict (ingredient_id) do update set
    food_category_id = excluded.food_category_id,
    updated_at = now();
end;
$$;

-- Fjern en eksplisitt plassering (no-op hvis den ikke finnes) – ingrediensen følger standardplasseringen igjen.
create or replace function delete_ingredient_category_placement(p_ingredient_id text)
returns void
language plpgsql
security invoker
as $$
begin
  delete from ingredient_category_placements where ingredient_id = p_ingredient_id;
end;
$$;

revoke execute on function create_food_category(text) from public;
grant execute on function create_food_category(text) to service_role;
revoke execute on function rename_food_category(uuid, text) from public;
grant execute on function rename_food_category(uuid, text) to service_role;
revoke execute on function reorder_food_categories(uuid[]) from public;
grant execute on function reorder_food_categories(uuid[]) to service_role;
revoke execute on function set_food_category_agent_instructions(uuid, text) from public;
grant execute on function set_food_category_agent_instructions(uuid, text) to service_role;
revoke execute on function delete_food_category(uuid) from public;
grant execute on function delete_food_category(uuid) to service_role;
revoke execute on function set_ingredient_category_placement(text, uuid) from public;
grant execute on function set_ingredient_category_placement(text, uuid) to service_role;
revoke execute on function delete_ingredient_category_placement(text) from public;
grant execute on function delete_ingredient_category_placement(text) to service_role;
