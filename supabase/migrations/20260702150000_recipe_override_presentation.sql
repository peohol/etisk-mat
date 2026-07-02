-- ADR 0152: admin redigerer oppskrifter DIREKTE på oppskriftssiden – også presentasjonen (strukturerte
-- steg med tekst/rekkefølge/fase/utstyr/timere, utstyrslisten og detaljer som tittel/beskrivelse/
-- porsjoner/tid). Overlegget `recipe_overrides` (ADR 0132) bar til nå kun ingredienslista; denne
-- migrasjonen legger til en valgfri `presentation`-kolonne (jsonb, camelCase `RecipePresentationOverride`,
-- validert mot Zod i repository-laget FØR skriving). Skår overstyres fortsatt ALDRI – de regnes på nytt
-- fra ingredienslista per forespørsel.
--
-- Audit-loggen (`recipe_override_audit`, ADR 0132 slice 6) utvides tilsvarende med snapshot-kolonner for
-- presentasjonen, slik at «angre siste endring» også kan gjenopprette presentasjonen sporbart.
--
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml). Ingen tilkobling fra repoet.

alter table recipe_overrides add column if not exists presentation jsonb;

alter table recipe_override_audit add column if not exists presentation jsonb;
alter table recipe_override_audit add column if not exists previous_presentation jsonb;

-- Atomisk upsert av ÉT overlegg (samtidighetstrygt – én rad, ingen les-endre-skriv). `override` er en
-- validert RecipeOverride (domeneform, camelCase); repository-laget validerer mot Zod FØR kallet.
-- Erstatter funksjonen fra 20260629130000 med presentasjonsfeltet; ellers uendret semantikk.
create or replace function upsert_recipe_override(override jsonb)
returns void
language plpgsql
security invoker
as $$
begin
  insert into recipe_overrides (recipe_id, ingredients, presentation, updated_by, created_at, updated_at)
  values (
    override->>'recipeId',
    coalesce(override->'ingredients', '[]'::jsonb),
    override->'presentation',
    case when override ? 'updatedBy' then override->>'updatedBy' else null end,
    now(),
    now()
  )
  on conflict (recipe_id) do update set
    ingredients  = excluded.ingredients,
    presentation = excluded.presentation,
    updated_by   = excluded.updated_by,
    updated_at   = now();
end;
$$;

revoke execute on function upsert_recipe_override(jsonb) from public;
grant execute on function upsert_recipe_override(jsonb) to service_role;
