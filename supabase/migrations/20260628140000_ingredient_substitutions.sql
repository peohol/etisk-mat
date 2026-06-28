-- Fase 7 (ADR 0124): oppskrift-scopede ingrediens-substitusjoner + atomisk replace-RPC.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml). Ingen tilkobling fra repoet.
--
-- Kildebelagte, oppskrift-scopede substitusjoner (IngredientSubstitution, ADR 0124): konkrete
-- alternativer for ÉN ingredienslinje i en oppskrift. DISTINKT fra de globale brukerpreferansene
-- (user_preferences.substitutions, ADR 0045). Speiler recipe_steps: en per-oppskrift-SAMLING knyttet
-- til recipe_id (on delete cascade), liste-/strukturfelt som jsonb, RLS server-only (ingen policyer).
--
-- `recipe_ingredient_position` peker på linjens posisjon i recipe_ingredients (= nøkkelen
-- (recipe_id, position)), samme referansemønster som recipe_steps' ingredient_refs (ADR 0026). Vi
-- legger bevisst INGEN hard FK på (recipe_id, position): den autoritative integriteten håndheves i
-- replace-RPC-en (validerer + låser linjene i samme transaksjon), akkurat som for recipe_steps.
-- `source` lagres som jsonb (innebygd SourceMetadata, som scores.explanation) – provenance er påkrevd.

create table if not exists ingredient_substitutions (
  id uuid primary key,
  recipe_id uuid not null references recipes(id) on delete cascade,
  recipe_ingredient_position integer not null check (recipe_ingredient_position >= 0),
  alternatives jsonb not null default '[]'::jsonb,
  rationale text,
  confidence double precision not null check (confidence between 0 and 1),
  source jsonb not null,
  provenance_run_id uuid references provenance_runs(id),
  status text not null default 'draft' check (status in ('draft', 'needs_review', 'published')),
  is_example_data boolean not null default false,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  -- Eksempeldata kan ikke publiseres (speiler domenets superRefine + recipes-invarianten).
  constraint ingredient_substitutions_example_not_published
    check (not (is_example_data and status = 'published'))
);
alter table ingredient_substitutions enable row level security;

create index if not exists ingredient_substitutions_recipe_id_idx
  on ingredient_substitutions (recipe_id);
create index if not exists ingredient_substitutions_recipe_line_idx
  on ingredient_substitutions (recipe_id, recipe_ingredient_position);
create index if not exists ingredient_substitutions_provenance_run_id_idx
  on ingredient_substitutions (provenance_run_id);

-- Atomisk erstatning: slett alle substitusjoner for oppskriften og sett inn det nye settet i én
-- transaksjon. Feiler en del (FK/CHECK), rulles alt tilbake. SECURITY INVOKER; EXECUTE kun til
-- service_role. Hver `subs`-element er en validert IngredientSubstitution (domeneform, camelCase).
--
-- Integriteten på `recipe_ingredient_position` håndheves TRANSAKSJONELT her (speiler
-- replace_recipe_steps, ADR 0027): en app-side pre-sjekk kan lese posisjoner som slettes/omrokkeres FØR
-- RPC-en kjører (TOCTOU-race), og en service-role-kaller kan omgå repository-laget helt. Siden
-- linjereferansen ligger i en kolonne (ingen FK), låser vi linjene FOR SHARE OG verifiserer at hver
-- innkommende posisjon faktisk finnes – i samme transaksjon som skrivingen.
create or replace function replace_ingredient_substitutions(p_recipe_id uuid, subs jsonb)
returns void
language plpgsql
security invoker
as $$
begin
  -- Lås oppskriftens ingredienslinjer (FOR SHARE) så samtidige transaksjoner ikke kan slette/omrokkere
  -- dem mens vi skriver substitusjonene. Holder til denne transaksjonen committer.
  perform 1 from recipe_ingredients where recipe_id = p_recipe_id for share;

  -- Valider at hver refererte ingredienslinje finnes – i samme transaksjon som skrivingen.
  if exists (
    select 1
    from jsonb_array_elements(subs) as s(sub)
    where not exists (
      select 1 from recipe_ingredients ri
      where ri.recipe_id = p_recipe_id
        and ri.position = (sub->>'recipeIngredientPosition')::integer
    )
  ) then
    raise exception 'replace_ingredient_substitutions: en substitusjon refererer en ingredienslinje som ikke finnes i oppskriften %', p_recipe_id;
  end if;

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

revoke execute on function replace_ingredient_substitutions(uuid, jsonb) from public;
grant execute on function replace_ingredient_substitutions(uuid, jsonb) to service_role;
