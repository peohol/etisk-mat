-- Matlagingsmodus fase 3 (ADR 0027): recipe_steps + atomisk RPC for å erstatte en oppskrifts steg.
-- Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.
--
-- Strukturerte veiledede steg (RecipeStep[], ADR 0026) for en oppskrift. Speiler recipe_ingredients:
-- komposittnøkkel (recipe_id, position) bevarer rekkefølge (position = domenets RecipeStep.order),
-- on delete cascade, RLS server-only. Liste-/strukturfelt lagres som jsonb. `provenance_run_id` peker
-- på kjøringen som produserte stegene (agent-generering; null for deterministisk baseline).

create table if not exists recipe_steps (
  recipe_id uuid not null references recipes(id) on delete cascade,
  position integer not null,
  step_id text not null,
  kind text not null check (kind in (
    'preheat','gather_ingredients','gather_equipment','prep','measure','combine',
    'cook','bake','wait','rest','serve','note'
  )),
  step_text text not null,
  timer jsonb,
  sensory_cue text,
  ingredient_refs jsonb not null default '[]'::jsonb,
  equipment jsonb not null default '[]'::jsonb,
  depends_on jsonb not null default '[]'::jsonb,
  provenance_run_id uuid references provenance_runs(id),
  primary key (recipe_id, position)
);
alter table recipe_steps enable row level security;

create index if not exists recipe_steps_provenance_run_id_idx
  on recipe_steps (provenance_run_id);

-- Atomisk erstatning: slett alle steg for oppskriften og sett inn det nye settet i én transaksjon.
-- Feiler en del (FK/CHECK), rulles alt tilbake. SECURITY INVOKER; EXECUTE kun til service_role.
-- `p_provenance_run_id` (kan være null) settes på alle stegene. `steps` er et jsonb-array av RecipeStep.
create or replace function replace_recipe_steps(p_recipe_id uuid, steps jsonb, p_provenance_run_id uuid)
returns void
language plpgsql
security invoker
as $$
begin
  delete from recipe_steps where recipe_steps.recipe_id = p_recipe_id;

  insert into recipe_steps (
    recipe_id, position, step_id, kind, step_text, timer, sensory_cue,
    ingredient_refs, equipment, depends_on, provenance_run_id
  )
  select
    p_recipe_id,
    (step->>'order')::integer,
    step->>'id',
    step->>'kind',
    step->>'text',
    case when jsonb_typeof(step->'timer') = 'object' then step->'timer' else null end,
    step->>'sensoryCue',
    coalesce(case when jsonb_typeof(step->'ingredientRefs') = 'array' then step->'ingredientRefs' end, '[]'::jsonb),
    coalesce(case when jsonb_typeof(step->'equipment') = 'array' then step->'equipment' end, '[]'::jsonb),
    coalesce(case when jsonb_typeof(step->'dependsOn') = 'array' then step->'dependsOn' end, '[]'::jsonb),
    p_provenance_run_id
  from jsonb_array_elements(steps) as s(step);
end;
$$;

revoke execute on function replace_recipe_steps(uuid, jsonb, uuid) from public;
grant execute on function replace_recipe_steps(uuid, jsonb, uuid) to service_role;
