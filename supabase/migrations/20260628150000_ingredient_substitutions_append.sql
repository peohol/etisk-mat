-- Fase 7 (ADR 0124): samtidighetstrygg APPEND av én substitusjon (Codex P2 på #347).
-- Kjøres MOT DEV via GitHub Actions. Ingen tilkobling fra repoet.
--
-- `replace_ingredient_substitutions` bytter hele settet for en oppskrift. Et «legg til ÉN»-flyt som
-- leser hele settet app-side og deretter kaller replace, taper en samtidig innsending (siste skriver
-- vinner). Denne RPC-en setter inn ÉN rad atomisk – med samme transaksjonelle linjeposisjon-validering
-- og FOR SHARE-lås som replace-RPC-en – så to admins kan legge til samtidig uten å overskrive hverandre.

create or replace function add_ingredient_substitution(p_recipe_id uuid, sub jsonb)
returns void
language plpgsql
security invoker
as $$
begin
  -- Lås oppskriftens ingredienslinjer (FOR SHARE) så de ikke slettes/omrokkeres mens vi skriver.
  perform 1 from recipe_ingredients where recipe_id = p_recipe_id for share;

  -- Valider at den refererte linjeposisjonen finnes – i samme transaksjon som innsettingen.
  if not exists (
    select 1 from recipe_ingredients ri
    where ri.recipe_id = p_recipe_id
      and ri.position = (sub->>'recipeIngredientPosition')::integer
  ) then
    raise exception 'add_ingredient_substitution: substitusjonen refererer en ingredienslinje som ikke finnes i oppskriften %', p_recipe_id;
  end if;

  insert into ingredient_substitutions (
    id, recipe_id, recipe_ingredient_position, alternatives, rationale, confidence, source,
    provenance_run_id, status, is_example_data, created_at, updated_at
  )
  values (
    (sub->>'id')::uuid,
    p_recipe_id,
    (sub->>'recipeIngredientPosition')::integer,
    coalesce(case when jsonb_typeof(sub->'alternatives') = 'array' then sub->'alternatives' end, '[]'::jsonb),
    sub->>'rationale',
    (sub->>'confidence')::double precision,
    sub->'source',
    case when sub ? 'provenanceRunId' then (sub->>'provenanceRunId')::uuid else null end,
    coalesce(sub->>'status', 'draft'),
    coalesce((sub->>'isExampleData')::boolean, false),
    (sub->>'createdAt')::timestamptz,
    (sub->>'updatedAt')::timestamptz
  );
end;
$$;

revoke execute on function add_ingredient_substitution(uuid, jsonb) from public;
grant execute on function add_ingredient_substitution(uuid, jsonb) to service_role;
