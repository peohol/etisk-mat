-- #869: panering. Linjen lagrer rollen sin: maten som paneres, melet, det som er blandet i melet, eller strøet
-- (`none` = avgjort at oppskriften ikke har panering). NULL = ikke panering, eller ikke avgjort. Hvor mye som
-- fester seg, lagres ikke; koden regner det ut. Agentene avgjør rollene med handlingen `set_coating`, med
-- uavhengig kontroll.
--
-- Bare en utvidelse. Rekkefølgen mot utrullingen er fri: gammel kode leser ikke feltet, og ny kode leser en
-- manglende kolonne som «ikke avgjort». Idempotent.
alter table recipe_ingredients add column if not exists coating_role text;

alter table recipe_ingredients drop constraint if exists recipe_ingredients_coating_role_check;
alter table recipe_ingredients
  add constraint recipe_ingredients_coating_role_check
  check (coating_role in ('coated', 'flour', 'flour_mix', 'crumb', 'none')) not valid;

alter table review_resolutions drop constraint if exists review_resolutions_action_check;
alter table review_resolutions
  add constraint review_resolutions_action_check
  check (
    action in (
      'choose_match', 'enter_data', 'borrow_data', 'set_quantity',
      'set_edible_weight', 'set_coating', 'correct_from_source', 'accept_unspecified',
      'add_ingredient', 'set_servings', 'incorporate_subrecipe', 'link_subrecipe', 'edit_steps',
      'remove', 'requeue', 'dismiss'
    )
  ) not valid;

alter table review_resolution_audit drop constraint if exists review_resolution_audit_action_check;
alter table review_resolution_audit
  add constraint review_resolution_audit_action_check
  check (
    action in (
      'choose_match', 'enter_data', 'borrow_data', 'set_quantity',
      'set_edible_weight', 'set_coating', 'correct_from_source', 'accept_unspecified',
      'add_ingredient', 'set_servings', 'incorporate_subrecipe', 'link_subrecipe', 'edit_steps',
      'remove', 'requeue', 'dismiss'
    )
  ) not valid;

-- RPC-ene lister kolonnene eksplisitt. Ellers uendret fra 20261228070000.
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
    counted_unit, form, edible_fraction, edible_fraction_food_id, coating_role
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
    line->>'coating_role'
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
    counted_unit, form, edible_fraction, edible_fraction_food_id, coating_role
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
    line->>'coating_role'
  from jsonb_array_elements(lines) with ordinality as t(line, ord);
end;
$$;

-- create or replace bevarer privilegier, men vi reasserterer dem eksplisitt (server-only).
revoke execute on function insert_recipe_with_ingredients(jsonb, jsonb) from public;
revoke execute on function upsert_recipe_with_ingredients(jsonb, jsonb) from public;
grant execute on function insert_recipe_with_ingredients(jsonb, jsonb) to service_role;
grant execute on function upsert_recipe_with_ingredients(jsonb, jsonb) to service_role;
