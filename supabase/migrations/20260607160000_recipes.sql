-- Fase 8B-2C-i: recipes + recipe_ingredients, med atomisk RPC for lagring.
-- Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.

create table if not exists recipes (
  id uuid primary key,
  title text not null,
  slug text not null unique,
  description text,
  servings integer not null check (servings > 0),
  steps text[] not null,
  source_snapshot_id uuid not null references source_snapshots(id),
  status text not null default 'draft' check (status in ('draft','needs_review','published')),
  is_example_data boolean not null default false,
  tags text[] not null default '{}',
  created_at timestamptz not null,
  updated_at timestamptz not null,
  constraint recipes_published_not_example check (status <> 'published' or is_example_data = false)
);
alter table recipes enable row level security;

-- Linjer i en oppskrift. Komposittnøkkel (recipe_id, position) bevarer rekkefølge;
-- ingen surrogatnøkkel siden domenets RecipeIngredient ikke har egen id.
create table if not exists recipe_ingredients (
  recipe_id uuid not null references recipes(id) on delete cascade,
  ingredient_id uuid not null references ingredients(id),
  position integer not null,
  display_quantity double precision not null check (display_quantity > 0),
  display_unit text not null check (display_unit in ('g','ml','ts','ss','stk')),
  canonical_quantity double precision not null check (canonical_quantity > 0),
  canonical_unit text not null check (canonical_unit in ('g','ml')),
  note text,
  optional boolean not null default false,
  primary key (recipe_id, position)
);
alter table recipe_ingredients enable row level security;

create index if not exists recipe_ingredients_ingredient_id_idx on recipe_ingredients (ingredient_id);

-- Atomisk lagring: oppskriftsrad + linjer i én transaksjon (se ADR 0014/0015). Feiler en del
-- (FK/CHECK), rulles alt tilbake. SECURITY INVOKER; EXECUTE kun til service_role (server-only).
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
    status, is_example_data, tags, created_at, updated_at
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
    status, is_example_data, tags, created_at, updated_at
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

revoke execute on function insert_recipe_with_ingredients(jsonb, jsonb) from public;
revoke execute on function upsert_recipe_with_ingredients(jsonb, jsonb) from public;
grant execute on function insert_recipe_with_ingredients(jsonb, jsonb) to service_role;
grant execute on function upsert_recipe_with_ingredients(jsonb, jsonb) to service_role;
