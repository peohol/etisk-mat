-- #674 (ADR 20261226-a2bw pkt. 7): kilden oppgir porsjonene som et intervall («6–8 porsjoner»).
--
-- `servings` er fortsatt antallet koden regner med. De to nye feltene er kildens intervall, som leseren ser.
-- NULL = kilden oppgir ikke et intervall.
--
-- Bare en utvidelse. Rekkefølgen mot utrullingen er fri: gammel kode leser ikke feltene, og ny kode leser en
-- manglende kolonne som «ikke et intervall». Idempotent.
alter table recipes add column if not exists servings_min integer;
alter table recipes add column if not exists servings_max integer;

-- `coalesce(…, false)`: en CHECK godtar NULL, så et halvt utfylt intervall ville ellers sluppet gjennom.
alter table recipes drop constraint if exists recipes_servings_range_check;
alter table recipes
  add constraint recipes_servings_range_check
  check (
    (servings_min is null and servings_max is null)
    or coalesce(
      servings_min > 0 and servings_min < servings_max
      and servings between servings_min and servings_max
      and not servings_not_in_source,
      false
    )
  );

-- RPC-ene lister kolonnene eksplisitt. Ellers uendret fra 20261226190000.
create or replace function insert_recipe_with_ingredients(recipe jsonb, lines jsonb)
returns void
language plpgsql
security invoker
as $$
declare
  v_id uuid := (recipe->>'id')::uuid;
begin
  insert into recipes (
    id, title, slug, description, servings, servings_not_in_source, servings_estimate_approved,
    servings_min, servings_max,
    steps, source_snapshot_id,
    status, is_example_data, tags, provenance_run_id, external_id,
    total_time_minutes, equipment, preparation_steps, cooking_steps, structured_steps,
    created_at, updated_at
  ) values (
    v_id,
    recipe->>'title',
    recipe->>'slug',
    recipe->>'description',
    (recipe->>'servings')::integer,
    coalesce((recipe->>'servings_not_in_source')::boolean, false),
    coalesce((recipe->>'servings_estimate_approved')::boolean, false),
    (recipe->>'servings_min')::integer,
    (recipe->>'servings_max')::integer,
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'steps') with ordinality as s(v, ord)), '{}'::text[]),
    (recipe->>'source_snapshot_id')::uuid,
    recipe->>'status',
    (recipe->>'is_example_data')::boolean,
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'tags') with ordinality as g(v, ord)), '{}'::text[]),
    (recipe->>'provenance_run_id')::uuid,
    recipe->>'external_id',
    (recipe->>'total_time_minutes')::integer,
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'equipment') with ordinality as e(v, ord)), '{}'::text[]),
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'preparation_steps') with ordinality as p(v, ord)), '{}'::text[]),
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'cooking_steps') with ordinality as c(v, ord)), '{}'::text[]),
    case when jsonb_typeof(recipe->'structured_steps') = 'array' then recipe->'structured_steps' else null end,
    (recipe->>'created_at')::timestamptz,
    (recipe->>'updated_at')::timestamptz
  );

  insert into recipe_ingredients (
    recipe_id, ingredient_id, position, display_quantity, display_quantity_min, display_unit,
    canonical_quantity, canonical_unit, note, section, optional, sub_recipe_id,
    counted_unit, form
  )
  select
    v_id,
    (line->>'ingredient_id')::uuid,
    (ord - 1)::integer,
    (line->>'display_quantity')::double precision,
    (line->>'display_quantity_min')::double precision,
    line->>'display_unit',
    (line->>'canonical_quantity')::double precision,
    line->>'canonical_unit',
    line->>'note',
    line->>'section',
    coalesce((line->>'optional')::boolean, false),
    (line->>'sub_recipe_id')::uuid,
    line->>'counted_unit',
    line->>'form'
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
    id, title, slug, description, servings, servings_not_in_source, servings_estimate_approved,
    servings_min, servings_max,
    steps, source_snapshot_id,
    status, is_example_data, tags, provenance_run_id, external_id,
    total_time_minutes, equipment, preparation_steps, cooking_steps, structured_steps,
    created_at, updated_at
  ) values (
    v_id,
    recipe->>'title',
    recipe->>'slug',
    recipe->>'description',
    (recipe->>'servings')::integer,
    coalesce((recipe->>'servings_not_in_source')::boolean, false),
    coalesce((recipe->>'servings_estimate_approved')::boolean, false),
    (recipe->>'servings_min')::integer,
    (recipe->>'servings_max')::integer,
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'steps') with ordinality as s(v, ord)), '{}'::text[]),
    (recipe->>'source_snapshot_id')::uuid,
    recipe->>'status',
    (recipe->>'is_example_data')::boolean,
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'tags') with ordinality as g(v, ord)), '{}'::text[]),
    (recipe->>'provenance_run_id')::uuid,
    recipe->>'external_id',
    (recipe->>'total_time_minutes')::integer,
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'equipment') with ordinality as e(v, ord)), '{}'::text[]),
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'preparation_steps') with ordinality as p(v, ord)), '{}'::text[]),
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'cooking_steps') with ordinality as c(v, ord)), '{}'::text[]),
    case when jsonb_typeof(recipe->'structured_steps') = 'array' then recipe->'structured_steps' else null end,
    (recipe->>'created_at')::timestamptz,
    (recipe->>'updated_at')::timestamptz
  )
  on conflict (id) do update set
    title = excluded.title,
    slug = excluded.slug,
    description = excluded.description,
    servings = excluded.servings,
    servings_not_in_source = excluded.servings_not_in_source,
    servings_estimate_approved = excluded.servings_estimate_approved,
    servings_min = excluded.servings_min,
    servings_max = excluded.servings_max,
    steps = excluded.steps,
    source_snapshot_id = excluded.source_snapshot_id,
    status = excluded.status,
    is_example_data = excluded.is_example_data,
    tags = excluded.tags,
    provenance_run_id = excluded.provenance_run_id,
    external_id = excluded.external_id,
    total_time_minutes = excluded.total_time_minutes,
    equipment = excluded.equipment,
    preparation_steps = excluded.preparation_steps,
    cooking_steps = excluded.cooking_steps,
    structured_steps = excluded.structured_steps,
    created_at = excluded.created_at,
    updated_at = excluded.updated_at;

  delete from recipe_ingredients where recipe_id = v_id;

  insert into recipe_ingredients (
    recipe_id, ingredient_id, position, display_quantity, display_quantity_min, display_unit,
    canonical_quantity, canonical_unit, note, section, optional, sub_recipe_id,
    counted_unit, form
  )
  select
    v_id,
    (line->>'ingredient_id')::uuid,
    (ord - 1)::integer,
    (line->>'display_quantity')::double precision,
    (line->>'display_quantity_min')::double precision,
    line->>'display_unit',
    (line->>'canonical_quantity')::double precision,
    line->>'canonical_unit',
    line->>'note',
    line->>'section',
    coalesce((line->>'optional')::boolean, false),
    (line->>'sub_recipe_id')::uuid,
    line->>'counted_unit',
    line->>'form'
  from jsonb_array_elements(lines) with ordinality as t(line, ord);
end;
$$;

-- create or replace bevarer privilegier, men vi reasserterer dem eksplisitt (server-only).
revoke execute on function insert_recipe_with_ingredients(jsonb, jsonb) from public;
revoke execute on function upsert_recipe_with_ingredients(jsonb, jsonb) from public;
grant execute on function insert_recipe_with_ingredients(jsonb, jsonb) to service_role;
grant execute on function upsert_recipe_with_ingredients(jsonb, jsonb) to service_role;
