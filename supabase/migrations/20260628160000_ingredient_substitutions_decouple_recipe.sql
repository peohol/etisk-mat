-- Fase 7 (ADR 0124): koble substitusjoner fra DB-oppskriftsraden (repo-eier-feilrapport på #349).
-- Kjøres MOT DEV via GitHub Actions. Ingen tilkobling fra repoet.
--
-- Bakgrunn: appen viser de INNBAKTE publiserte oppskriftene (pipeline-korpuset), mens `recipes`-tabellen
-- bare har de seedede eksemplene – som kan ha FÆRRE/andre ingredienslinjer. Substitusjoner nøkles på
-- linjeposisjon, så når admin redigerte DB-kopien (færre linjer) havnet substitusjonen på feil
-- ingrediens i den viste oppskriften (f.eks. «rapsolje» (pos 3 i DB-kopi = pos 2) → «løk» i visningen).
--
-- Fiks: admin redigerer nå NØYAKTIG den viste oppskriften, og posisjonen valideres app-side mot den
-- (ikke mot `recipe_ingredients`). `ingredient_substitutions.recipe_id` er fortsatt den deterministiske
-- fixture→uuid-en (samme bro som lesingen/live-ratings), men trenger ikke lenger en `recipes`-rad:
--   1. Dropp FK-en til `recipes` (innbakte oppskrifter har ofte ingen `recipes`-rad).
--   2. Fjern den transaksjonelle linjeposisjon-valideringen + FOR SHARE-låsen i RPC-ene (de validerte mot
--      feil oppskrift). RPC-ene gjør nå rene skriv; integriteten håndheves app-side mot den viste oppskriften.

alter table ingredient_substitutions
  drop constraint if exists ingredient_substitutions_recipe_id_fkey;

-- Append av ÉN substitusjon (samtidighetstrygt – én rad). Ingen recipe_ingredients-avhengighet lenger.
create or replace function add_ingredient_substitution(p_recipe_id uuid, sub jsonb)
returns void
language plpgsql
security invoker
as $$
begin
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

-- Atomisk erstatning av HELE settet for en oppskrift (slett + sett inn). Ingen recipe_ingredients-
-- avhengighet lenger.
create or replace function replace_ingredient_substitutions(p_recipe_id uuid, subs jsonb)
returns void
language plpgsql
security invoker
as $$
begin
  delete from ingredient_substitutions where ingredient_substitutions.recipe_id = p_recipe_id;

  insert into ingredient_substitutions (
    id, recipe_id, recipe_ingredient_position, alternatives, rationale, confidence, source,
    provenance_run_id, status, is_example_data, created_at, updated_at
  )
  select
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
  from jsonb_array_elements(subs) as s(sub);
end;
$$;

revoke execute on function add_ingredient_substitution(uuid, jsonb) from public;
grant execute on function add_ingredient_substitution(uuid, jsonb) to service_role;
revoke execute on function replace_ingredient_substitutions(uuid, jsonb) from public;
grant execute on function replace_ingredient_substitutions(uuid, jsonb) to service_role;
