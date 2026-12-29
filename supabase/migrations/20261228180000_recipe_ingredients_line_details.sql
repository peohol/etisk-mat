-- #924: feltene på en linje som beregningen leser, men som ikke har egen kolonne (kildens ordlyd, tilstand, pynt
-- og godtatt uten mengde). Uten dem kunne nettstedet regne annerledes enn oppskriftsfilene. NULL = ingen av dem.
-- Innholdet valideres av `RecipeIngredient` når det leses.
--
-- Bare en utvidelse. Rekkefølgen mot utrullingen er fri: gammel kode leser ikke feltet, og ny kode leser en
-- manglende kolonne som «ingen av dem». Idempotent.
alter table recipe_ingredients add column if not exists line_details jsonb;

-- RPC-ene lister kolonnene eksplisitt. Ellers uendret fra 20261228150000.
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
    counted_unit, form, edible_fraction, edible_fraction_food_id, edible_fraction_ean,
    coating_role, line_details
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
    line->>'form',
    (line->>'edible_fraction')::double precision,
    line->>'edible_fraction_food_id',
    line->>'edible_fraction_ean',
    line->>'coating_role',
    case when jsonb_typeof(line->'line_details') = 'object' then line->'line_details' else null end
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
    counted_unit, form, edible_fraction, edible_fraction_food_id, edible_fraction_ean,
    coating_role, line_details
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
    line->>'form',
    (line->>'edible_fraction')::double precision,
    line->>'edible_fraction_food_id',
    line->>'edible_fraction_ean',
    line->>'coating_role',
    case when jsonb_typeof(line->'line_details') = 'object' then line->'line_details' else null end
  from jsonb_array_elements(lines) with ordinality as t(line, ord);
end;
$$;

-- create or replace bevarer privilegier, men vi reasserterer dem eksplisitt (server-only).
revoke execute on function insert_recipe_with_ingredients(jsonb, jsonb) from public;
revoke execute on function upsert_recipe_with_ingredients(jsonb, jsonb) from public;
grant execute on function insert_recipe_with_ingredients(jsonb, jsonb) to service_role;
grant execute on function upsert_recipe_with_ingredients(jsonb, jsonb) to service_role;
