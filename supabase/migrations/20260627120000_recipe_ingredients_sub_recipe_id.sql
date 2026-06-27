-- ADR 0120: underoppskrift-referanse på en oppskriftslinje.
--
-- Ny nullable kolonne `sub_recipe_id` på recipe_ingredients: når en linje egentlig er en sammensatt
-- rett brukt som «ingrediens» (f.eks. pico de gallo i guacamole), peker feltet på underoppskriftens
-- `recipes`-rad. `ingredient_id` beholdes som linjens visnings-/plassholderidentitet (additivt felt,
-- speiler domenets RecipeIngredient.subRecipeId). Skåringslaget flater ut underoppskriftens
-- underliggende ingredienser inn i foreldreretten (massevektet, prinsipp 8) via buildEffectiveRecipe.
--
-- ON DELETE SET NULL: slettes underoppskriften, klares lenken (linjen faller tilbake til
-- plassholderingrediensen) – foreldreretten brytes ikke. Idempotent: add column / drop+add constraint
-- er no-ops ved gjentatt kjøring.

alter table recipe_ingredients add column if not exists sub_recipe_id uuid;

alter table recipe_ingredients drop constraint if exists recipe_ingredients_sub_recipe_id_fkey;
alter table recipe_ingredients
  add constraint recipe_ingredients_sub_recipe_id_fkey
  foreign key (sub_recipe_id) references recipes (id) on delete set null;

-- RPC-ene lister kolonnene eksplisitt og må derfor utvides med `sub_recipe_id`.
-- (line->>'sub_recipe_id')::uuid blir NULL når nøkkelen mangler/er null, så vanlige oppskrifter
-- (uten underoppskrift-referanse) lagres uendret.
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
    canonical_quantity, canonical_unit, note, section, optional, sub_recipe_id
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
    (line->>'sub_recipe_id')::uuid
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
    canonical_quantity, canonical_unit, note, section, optional, sub_recipe_id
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
    (line->>'sub_recipe_id')::uuid
  from jsonb_array_elements(lines) with ordinality as t(line, ord);
end;
$$;

-- create or replace bevarer eksisterende privilegier, men vi reasserterer dem eksplisitt
-- (server-only): EXECUTE trukket fra public, gitt til service_role.
revoke execute on function insert_recipe_with_ingredients(jsonb, jsonb) from public;
revoke execute on function upsert_recipe_with_ingredients(jsonb, jsonb) from public;
grant execute on function insert_recipe_with_ingredients(jsonb, jsonb) to service_role;
grant execute on function upsert_recipe_with_ingredients(jsonb, jsonb) to service_role;
