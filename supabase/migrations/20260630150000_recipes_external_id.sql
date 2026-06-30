-- ADR 0144: recipes.external_id som varig erstatning for fixture-id-broen (oppfølging av ADR 0141/0142/0143).
--
-- Web nøkler ALLE overlegg/substitusjoner/vurderinger på oppskriftens FIXTURE-id (f.eks.
-- «recipe-eggerore»), mens databasen lagrer en deterministisk UUIDv5 (ADR 0025/0049) som PK + slug.
-- Lese-stien gjenoppretter fixture-id-en med en bro (`recipe-id-bridge.ts`) som gjetter `recipe-${slug}`
-- + et lite unntakskart. Denne kolonnen gjør DB SELVBESKRIVENDE: seeden skriver den opprinnelige
-- fixture-id-en hit, og broen leser den direkte i stedet for å gjette.
--
-- NULLABLE + UNIK PARTIAL INDEX: ikke alle oppskriftsrader har en fixture-id (eksempel-/needs_review-
-- oppskrifter som ikke seedes fra det publiserte korpuset kan ha NULL), men når den er satt må den være
-- unik. `where external_id is not null` tillater flere NULL-rader samtidig som non-null er unik.
-- Idempotent (add column if not exists / create index if not exists / create or replace).

alter table recipes add column if not exists external_id text;
create unique index if not exists recipes_external_id_key
  on recipes (external_id)
  where external_id is not null;

-- RPC-ene lister kolonnene eksplisitt og må derfor utvides. Bygger videre på den nyeste versjonen
-- (20260630120000): legger til `external_id`. `recipe->>'external_id'` blir NULL når nøkkelen mangler,
-- så eksisterende kallere (uten feltet) lagrer uendret.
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
    status, is_example_data, tags, provenance_run_id, external_id,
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
    status, is_example_data, tags, provenance_run_id, external_id,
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
