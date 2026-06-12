-- ADR 0054: uspesifiserte ingrediensmengder og seksjonsinndelt ingrediensliste.
--
-- 1) Mengder som styres av individuelle forhold (lasagneplater, «salt etter behov») lagres uten
--    mengde: display_quantity/display_unit gjøres nullable. Begge NULL = domenets
--    `unspecifiedQuantity: true` (ingen egen kolonne – NULL-paret ER markøren i DB).
-- 2) Ny kolonne `section` for seksjonsinndelte ingredienslister («Tomatsaus», «Hvit saus»).
--
-- De eksisterende CHECK-ene (display_quantity > 0, display_unit in (...)) beholdes – de er
-- tilfredsstilt for NULL (CHECK feiler kun når uttrykket er FALSE, ikke når det er UNKNOWN).
-- Idempotent: drop not null/add column if not exists er no-ops ved gjentatt kjøring.

alter table recipe_ingredients alter column display_quantity drop not null;
alter table recipe_ingredients alter column display_unit drop not null;
alter table recipe_ingredients add column if not exists section text;

-- Samlet paringssjekk (defense-in-depth, speiler Zod-superRefine i RecipeIngredient).
-- Erstatter recipe_ingredients_canonical_pairing fra ADR 0029-migrasjonen:
--   a) kanonisk mengde og enhet oppgis samlet (begge eller ingen),
--   b) visningsmengde og -enhet oppgis samlet (begge eller ingen; begge NULL = uspesifisert),
--   c) deterministiske visningsenheter (g/ml/ts/ss) MÅ ha kanonisk mengde (kun stk får utelate),
--   d) uspesifiserte linjer (display_unit NULL) har ALDRI kanonisk mengde.
alter table recipe_ingredients drop constraint if exists recipe_ingredients_canonical_pairing;
alter table recipe_ingredients drop constraint if exists recipe_ingredients_quantity_pairing;
alter table recipe_ingredients
  add constraint recipe_ingredients_quantity_pairing
  check (
    ((canonical_quantity is null) = (canonical_unit is null))
    and ((display_quantity is null) = (display_unit is null))
    and (display_unit is null or display_unit = 'stk' or canonical_quantity is not null)
    and (display_unit is not null or canonical_quantity is null)
  );

-- RPC-ene lister kolonnene eksplisitt og må derfor utvides med `section`.
-- (line->>'display_quantity')::double precision blir NULL når nøkkelen mangler/er null, så
-- nullable mengder krever ingen annen endring enn kolonnetillegget.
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
    canonical_quantity, canonical_unit, note, section, optional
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
    canonical_quantity, canonical_unit, note, section, optional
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
    coalesce((line->>'optional')::boolean, false)
  from jsonb_array_elements(lines) with ordinality as t(line, ord);
end;
$$;

-- create or replace bevarer eksisterende privilegier, men vi reasserterer dem eksplisitt
-- (server-only): EXECUTE trukket fra public, gitt til service_role.
revoke execute on function insert_recipe_with_ingredients(jsonb, jsonb) from public;
revoke execute on function upsert_recipe_with_ingredients(jsonb, jsonb) from public;
grant execute on function insert_recipe_with_ingredients(jsonb, jsonb) to service_role;
grant execute on function upsert_recipe_with_ingredients(jsonb, jsonb) to service_role;
