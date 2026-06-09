-- Matlagingsmodus fase 3 (ADR 0027): gjør ingredient-referanse-valideringen TRANSAKSJONELL i RPC-en.
-- Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.
--
-- Bakgrunn (Codex P2 på #72): en app-side pre-sjekk av `recipeIngredientPosition` kan lese posisjoner
-- som slettes/omrokkeres FØR `replace_recipe_steps` kjører (TOCTOU-race), slik at steg lagres med
-- dinglende referanser. `recipe_steps.ingredient_refs` ligger i `jsonb` og kan ikke ha FK. Vi flytter
-- derfor integritetssjekken INN i RPC-en (samme transaksjon som slett/innsett) og LÅSER de refererte
-- ingredienslinjene (FOR SHARE) så de ikke endres samtidig. `create or replace` superseder #71-versjonen.

create or replace function replace_recipe_steps(p_recipe_id uuid, steps jsonb, p_provenance_run_id uuid)
returns void
language plpgsql
security invoker
as $$
begin
  -- Lås oppskriftens ingredienslinjer (FOR SHARE) så samtidige transaksjoner ikke kan slette/omrokkere
  -- dem mens vi skriver stegene. Holder til denne transaksjonen committer.
  perform 1 from recipe_ingredients where recipe_id = p_recipe_id for share;

  -- Valider at hver refererte ingredienslinje finnes – i samme transaksjon som skrivingen.
  if exists (
    select 1
    from jsonb_array_elements(steps) as s(step)
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(step->'ingredientRefs') = 'array' then step->'ingredientRefs' else '[]'::jsonb end
    ) as r(ref)
    where not exists (
      select 1 from recipe_ingredients ri
      where ri.recipe_id = p_recipe_id
        and ri.position = (r.ref->>'recipeIngredientPosition')::integer
    )
  ) then
    raise exception 'replace_recipe_steps: et steg refererer en ingredienslinje som ikke finnes i oppskriften %', p_recipe_id;
  end if;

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
