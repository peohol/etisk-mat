-- Fase 4 (ADR 0132): admin-redigeringsflate – «umiddelbar»-sporet lagrer den DETERMINISTISK redigerte
-- INGREDIENSLISTA i et DB-overlegg som oppskriftsvisningen union-er inn («DB vinner, bunt som fallback»,
-- som substitusjoner ADR 0124 og datalån ADR 0131). Skår overstyres ALDRI – de regnes på nytt fra denne
-- lista. Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml). Ingen tilkobling fra repoet.
--
-- `recipe_id` er oppskriftens VISNINGS-/fixture-id (f.eks. "recipe-eggerore"): ÉT overlegg per oppskrift
-- (siste vinner). Bevisst `text` + INGEN FK til `recipes` – de viste oppskriftene er bundlede fixtures,
-- ikke nødvendigvis Supabase-rader (samme valg som live-substitusjonene tok da de koblet fra FK-en,
-- ADR 0124). `ingredients` er hele den redigerte lista (array av RecipeIngredient, camelCase) – validert
-- mot Zod i repository-laget FØR skriving. `updated_by` er best-effort admin-aktør (provenans).
--
-- RLS er aktivert UTEN policyer (server-only via service_role), konsistent med øvrige admin-tabeller.

create table if not exists recipe_overrides (
  recipe_id   text primary key,
  ingredients jsonb not null,
  updated_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table recipe_overrides enable row level security;

-- Idempotent: en allerede-opprettet tabell (DEV fra første kjøring) får også defaultene.
alter table recipe_overrides alter column created_at set default now();
alter table recipe_overrides alter column updated_at set default now();

-- Atomisk upsert av ÉT overlegg (samtidighetstrygt – én rad, ingen les-endre-skriv). `override` er en
-- validert RecipeOverride (domeneform, camelCase); repository-laget validerer mot Zod FØR kallet. DB-en
-- setter timestamps med `now()` (stabil per transaksjon). SECURITY INVOKER; EXECUTE kun til service_role.
create or replace function upsert_recipe_override(override jsonb)
returns void
language plpgsql
security invoker
as $$
begin
  insert into recipe_overrides (recipe_id, ingredients, updated_by, created_at, updated_at)
  values (
    override->>'recipeId',
    coalesce(override->'ingredients', '[]'::jsonb),
    case when override ? 'updatedBy' then override->>'updatedBy' else null end,
    now(),
    now()
  )
  on conflict (recipe_id) do update set
    ingredients = excluded.ingredients,
    updated_by  = excluded.updated_by,
    updated_at  = now();
end;
$$;

-- Sletter ÉT overlegg (no-op hvis det ikke finnes; «vis bunt-versjonen igjen»). SECURITY INVOKER;
-- EXECUTE kun til service_role.
create or replace function delete_recipe_override(p_recipe_id text)
returns void
language plpgsql
security invoker
as $$
begin
  delete from recipe_overrides where recipe_id = p_recipe_id;
end;
$$;

revoke execute on function upsert_recipe_override(jsonb) from public;
grant execute on function upsert_recipe_override(jsonb) to service_role;
revoke execute on function delete_recipe_override(text) from public;
grant execute on function delete_recipe_override(text) to service_role;
