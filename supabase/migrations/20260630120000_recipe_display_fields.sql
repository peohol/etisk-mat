-- ADR 0136: persistér oppskriftenes VISNINGSFELTER (forutsetning for at web kan lese oppskrifter
-- live fra databasen, steg 2 i ADR 0133).
--
-- `recipes`-tabellen lagret før bare et delsett (title/slug/description/servings/steps/tags/status/
-- kilde). Web-visningen (recipe-data.ts: kort + matlagingsmodus) bruker også tilberedningstid, utstyr,
-- forberedelses-/tilberedningssteg og strukturerte steg, samt linje-feltene countedUnit/form. Disse
-- legges nå til som NULLABLE/additivе kolonner (ingen endring for eksisterende rader) + RPC-ene
-- utvides tilsvarende. Idempotent (add column if not exists / create or replace).

-- Oppskriftsnivå.
alter table recipes add column if not exists total_time_minutes integer
  check (total_time_minutes is null or total_time_minutes > 0);
alter table recipes add column if not exists equipment text[] not null default '{}';
alter table recipes add column if not exists preparation_steps text[] not null default '{}';
alter table recipes add column if not exists cooking_steps text[] not null default '{}';
-- Strukturerte steg (RecipeStep[], ADR 0026/0104) lagres som jsonb. NULL = ikke generert.
alter table recipes add column if not exists structured_steps jsonb;

-- Linjenivå: telt delenhet («fedd»/«skive»/«båt», ADR 0123) + form («finhakket»/«revet», ADR 0099).
alter table recipe_ingredients add column if not exists counted_unit text;
alter table recipe_ingredients add column if not exists form text;

-- RPC-ene lister kolonnene eksplisitt og må derfor utvides. Bygger videre på den nyeste versjonen
-- (20260627120000): legger til de nye oppskrifts-/linjefeltene. Tekst-array-feltene leses med samme
-- array_agg-mønster som steps/tags; total_time_minutes/structured_steps/counted_unit/form blir NULL
-- når nøkkelen mangler – så eksisterende kallere (uten feltene) lagrer uendret.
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
    status, is_example_data, tags, provenance_run_id,
    total_time_minutes, equipment, preparation_steps, cooking_steps, structured_steps,
    created_at, updated_at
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
    (recipe->>'total_time_minutes')::integer,
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'equipment') with ordinality as e(v, ord)), '{}'::text[]),
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'preparation_steps') with ordinality as p(v, ord)), '{}'::text[]),
    coalesce((select array_agg(v order by ord) from jsonb_array_elements_text(recipe->'cooking_steps') with ordinality as c(v, ord)), '{}'::text[]),
    case when jsonb_typeof(recipe->'structured_steps') = 'array' then recipe->'structured_steps' else null end,
    (recipe->>'created_at')::timestamptz,
    (recipe->>'updated_at')::timestamptz
  );

  insert into recipe_ingredients (
    recipe_id, ingredient_id, position, display_quantity, display_unit,
    canonical_quantity, canonical_unit, note, section, optional, sub_recipe_id,
    counted_unit, form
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
    id, title, slug, description, servings, steps, source_snapshot_id,
    status, is_example_data, tags, provenance_run_id,
    total_time_minutes, equipment, preparation_steps, cooking_steps, structured_steps,
    created_at, updated_at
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
    steps = excluded.steps,
    source_snapshot_id = excluded.source_snapshot_id,
    status = excluded.status,
    is_example_data = excluded.is_example_data,
    tags = excluded.tags,
    provenance_run_id = excluded.provenance_run_id,
    total_time_minutes = excluded.total_time_minutes,
    equipment = excluded.equipment,
    preparation_steps = excluded.preparation_steps,
    cooking_steps = excluded.cooking_steps,
    structured_steps = excluded.structured_steps,
    created_at = excluded.created_at,
    updated_at = excluded.updated_at;

  delete from recipe_ingredients where recipe_id = v_id;

  insert into recipe_ingredients (
    recipe_id, ingredient_id, position, display_quantity, display_unit,
    canonical_quantity, canonical_unit, note, section, optional, sub_recipe_id,
    counted_unit, form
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
