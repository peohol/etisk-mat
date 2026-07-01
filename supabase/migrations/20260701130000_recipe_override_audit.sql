-- Append-only audit-logg for admin-redigeringer av publiserte oppskrifter (ADR 0132 slice 6, speiler
-- audit-mønsteret i ADR 0122). `recipe_overrides` holder gjeldende redigert ingrediensliste (ÉN rad per
-- oppskrift, upsert på recipe_id); denne tabellen er det fullstendige hendelses-sporet ved siden av, slik
-- at angre (som gjenoppretter/sletter overlegget) ikke er sporløst og overskriving ikke mister historikk.
--
-- Append-only: ÉN ny rad per hendelse (`applied` når en redigering lagres/erstattes, `undone` ved angre).
-- Derfor INGEN unik på `recipe_id` – flere rader per oppskrift er meningen. Hver rad bærer et SNAPSHOT av
-- ingredienslista hendelsen gjelder (`ingredients`) og den FORRIGE lista (`previous_ingredients`, nullable
-- = «ingen overlegg fra før», dvs. bunt-versjonen), slik at loggen er lesbar og angre er reversibelt uten
-- å slå opp den (kanskje slettede) `recipe_overrides`-raden.
--
-- `recipe_id` er oppskriftens VISNINGS-/fixture-id (samme nøkkel som `recipe_overrides.recipe_id`),
-- bevisst `text` UTEN hard FK (de viste oppskriftene er bundlede fixtures). `ingredients`/
-- `previous_ingredients` er jsonb (array av RecipeIngredient, camelCase) – validert mot Zod i repository-
-- laget FØR skriving.
--
-- RLS er aktivert UTEN policyer (server-only via service_role, som omgår RLS), konsistent med øvrige
-- admin-tabeller. Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml). Ingen tilkobling
-- fra repoet.

create table if not exists recipe_override_audit (
  id                   uuid primary key,
  recipe_id            text not null,
  event                text not null check (event in ('applied', 'undone')),
  ingredients          jsonb not null,
  previous_ingredients jsonb,
  updated_by           text,
  recorded_at          timestamptz not null
);
alter table recipe_override_audit enable row level security;

-- Oppslag per oppskrift (historikk for én oppskrift).
create index if not exists recipe_override_audit_recipe_idx
  on recipe_override_audit (recipe_id);
