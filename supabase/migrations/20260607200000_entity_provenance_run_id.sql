-- Fase 8B-2C-ii-d: koble produserte entiteter til en ProvenanceRun.
-- Kjøres MANUELT etter tidligere migrasjoner (krever at provenance_runs finnes). Ingen
-- tilkobling fra repoet.
--
-- Legger til en NULLABLE provenance_run_id-FK på ingredients/recipes/evidence_items. Ingen
-- backfill og ingen NOT NULL i denne fasen – eksisterende rader/fixtures forblir gyldige.
-- evidence_items skrives direkte (kolonnen er nok), mens ingredients/recipes skrives via RPC,
-- så insert/upsert-funksjonene må oppdateres til å sette provenance_run_id.

alter table ingredients add column if not exists provenance_run_id uuid references provenance_runs(id);
alter table recipes add column if not exists provenance_run_id uuid references provenance_runs(id);
alter table evidence_items add column if not exists provenance_run_id uuid references provenance_runs(id);

create index if not exists ingredients_provenance_run_idx on ingredients (provenance_run_id);
create index if not exists recipes_provenance_run_idx on recipes (provenance_run_id);
create index if not exists evidence_items_provenance_run_idx on evidence_items (provenance_run_id);

-- Oppdater ingrediens-RPC-ene slik at provenance_run_id settes (atomisk; jf. 20260607150000).
create or replace function insert_ingredient_with_evidence(ingredient jsonb, evidence_ids uuid[])
returns void
language plpgsql
security invoker
as $$
declare
  v_id uuid := (ingredient->>'id')::uuid;
begin
  insert into ingredients (
    id, canonical_name, slug, category, density_gram_per_ml, gram_per_piece,
    description, status, is_example_data, provenance_run_id, created_at, updated_at
  ) values (
    v_id,
    ingredient->>'canonical_name',
    ingredient->>'slug',
    ingredient->>'category',
    (ingredient->>'density_gram_per_ml')::double precision,
    (ingredient->>'gram_per_piece')::double precision,
    ingredient->>'description',
    ingredient->>'status',
    (ingredient->>'is_example_data')::boolean,
    (ingredient->>'provenance_run_id')::uuid,
    (ingredient->>'created_at')::timestamptz,
    (ingredient->>'updated_at')::timestamptz
  );

  insert into ingredient_evidence (ingredient_id, evidence_id)
  select v_id, e from (select distinct e from unnest(evidence_ids) as t(e)) d;
end;
$$;

create or replace function upsert_ingredient_with_evidence(ingredient jsonb, evidence_ids uuid[])
returns void
language plpgsql
security invoker
as $$
declare
  v_id uuid := (ingredient->>'id')::uuid;
begin
  insert into ingredients (
    id, canonical_name, slug, category, density_gram_per_ml, gram_per_piece,
    description, status, is_example_data, provenance_run_id, created_at, updated_at
  ) values (
    v_id,
    ingredient->>'canonical_name',
    ingredient->>'slug',
    ingredient->>'category',
    (ingredient->>'density_gram_per_ml')::double precision,
    (ingredient->>'gram_per_piece')::double precision,
    ingredient->>'description',
    ingredient->>'status',
    (ingredient->>'is_example_data')::boolean,
    (ingredient->>'provenance_run_id')::uuid,
    (ingredient->>'created_at')::timestamptz,
    (ingredient->>'updated_at')::timestamptz
  )
  on conflict (id) do update set
    canonical_name = excluded.canonical_name,
    slug = excluded.slug,
    category = excluded.category,
    density_gram_per_ml = excluded.density_gram_per_ml,
    gram_per_piece = excluded.gram_per_piece,
    description = excluded.description,
    status = excluded.status,
    is_example_data = excluded.is_example_data,
    provenance_run_id = excluded.provenance_run_id,
    created_at = excluded.created_at,
    updated_at = excluded.updated_at;

  delete from ingredient_evidence where ingredient_id = v_id;

  insert into ingredient_evidence (ingredient_id, evidence_id)
  select v_id, e from (select distinct e from unnest(evidence_ids) as t(e)) d;
end;
$$;

-- Oppdater oppskrift-RPC-ene tilsvarende (atomisk; jf. 20260607160000).
create or replace function insert_recipe_with_ingredients(recipe jsonb, lines jsonb)
returns void
language plpgsql
security invoker
as $$
declare
  v_id uuid := (recipe->>'id')::uuid;
begin
  insert into recipes (
    id, title, slug, description, servings, steps, source_snapshot_id,
    status, is_example_data, tags, provenance_run_id, created_at, updated_at
  ) values (
    v_id,
    recipe->>'title',
    recipe->>'slug',
    recipe->>'description',
    (recipe->>'servings')::integer,
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'steps') with ordinality as s(v, ord)), '{}'::text[]),
    (recipe->>'source_snapshot_id')::uuid,
    recipe->>'status',
    (recipe->>'is_example_data')::boolean,
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'tags') with ordinality as g(v, ord)), '{}'::text[]),
    (recipe->>'provenance_run_id')::uuid,
    (recipe->>'created_at')::timestamptz,
    (recipe->>'updated_at')::timestamptz
  );

  insert into recipe_ingredients (
    recipe_id, ingredient_id, position, display_quantity, display_unit,
    canonical_quantity, canonical_unit, note, optional
  )
  select
    v_id,
    (line->>'ingredient_id')::uuid,
    (ord - 1)::integer,
    (line->>'display_quantity')::double precision,
    line->>'display_unit',
    (line->>'canonical_quantity')::double precision,
    line->>'canonical_unit',
    line->>'note',
    coalesce((line->>'optional')::boolean, false)
  from jsonb_array_elements(lines) with ordinality as t(line, ord);
end;
$$;

create or replace function upsert_recipe_with_ingredients(recipe jsonb, lines jsonb)
returns void
language plpgsql
security invoker
as $$
declare
  v_id uuid := (recipe->>'id')::uuid;
begin
  insert into recipes (
    id, title, slug, description, servings, steps, source_snapshot_id,
    status, is_example_data, tags, provenance_run_id, created_at, updated_at
  ) values (
    v_id,
    recipe->>'title',
    recipe->>'slug',
    recipe->>'description',
    (recipe->>'servings')::integer,
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'steps') with ordinality as s(v, ord)), '{}'::text[]),
    (recipe->>'source_snapshot_id')::uuid,
    recipe->>'status',
    (recipe->>'is_example_data')::boolean,
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'tags') with ordinality as g(v, ord)), '{}'::text[]),
    (recipe->>'provenance_run_id')::uuid,
    (recipe->>'created_at')::timestamptz,
    (recipe->>'updated_at')::timestamptz
  )
  on conflict (id) do update set
    title = excluded.title,
    slug = excluded.slug,
    description = excluded.description,
    servings = excluded.servings,
    steps = excluded.steps,
    source_snapshot_id = excluded.source_snapshot_id,
    status = excluded.status,
    is_example_data = excluded.is_example_data,
    tags = excluded.tags,
    provenance_run_id = excluded.provenance_run_id,
    created_at = excluded.created_at,
    updated_at = excluded.updated_at;

  delete from recipe_ingredients where recipe_id = v_id;

  insert into recipe_ingredients (
    recipe_id, ingredient_id, position, display_quantity, display_unit,
    canonical_quantity, canonical_unit, note, optional
  )
  select
    v_id,
    (line->>'ingredient_id')::uuid,
    (ord - 1)::integer,
    (line->>'display_quantity')::double precision,
    line->>'display_unit',
    (line->>'canonical_quantity')::double precision,
    line->>'canonical_unit',
    line->>'note',
    coalesce((line->>'optional')::boolean, false)
  from jsonb_array_elements(lines) with ordinality as t(line, ord);
end;
$$;

-- create or replace bevarer eksisterende privilegier, men vi reasserterer dem eksplisitt
-- (server-only): EXECUTE trukket fra public, gitt til service_role.
revoke execute on function insert_ingredient_with_evidence(jsonb, uuid[]) from public;
revoke execute on function upsert_ingredient_with_evidence(jsonb, uuid[]) from public;
revoke execute on function insert_recipe_with_ingredients(jsonb, jsonb) from public;
revoke execute on function upsert_recipe_with_ingredients(jsonb, jsonb) from public;
grant execute on function insert_ingredient_with_evidence(jsonb, uuid[]) to service_role;
grant execute on function upsert_ingredient_with_evidence(jsonb, uuid[]) to service_role;
grant execute on function insert_recipe_with_ingredients(jsonb, jsonb) to service_role;
grant execute on function upsert_recipe_with_ingredients(jsonb, jsonb) to service_role;
