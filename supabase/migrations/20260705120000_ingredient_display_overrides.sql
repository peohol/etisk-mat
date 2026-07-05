-- ADR 0152-mønster: admin kan endre VISNINGSNAVN og KATEGORI på en ingrediens direkte på
-- ingredienssiden, uten kode eller ny deploy. Kjøres MOT DEV via GitHub Actions
-- (migrate-supabase-development.yml). Ingen tilkobling fra repoet.
--
-- Bakgrunn: ingrediensene stammer fra Matvaretabellen-korpuset (innebygd i koden) eller pipeline-
-- utkast/databasen. En innholdsredaktør trenger å kunne rette et upresist visningsnavn (f.eks.
-- «Melk, lettmelk 1,0 %» → «Lettmelk») eller en feil grovkategori. Denne tabellen er et redigerbart
-- OVERLEGG som legges oppå seed-ingrediensen per forespørsel («DB vinner, seed som fallback»), samme
-- mønster som datalån (ADR 0130/0131) og kildedyr (ADR 0136). Overlegget rører ALDRI `slug`
-- (URL-nøkkelen holdes stabil) eller deterministiske tall (næring/pris/miljø).
--
-- `ingredient_id` er ingrediensen overlegget gjelder og primærnøkkel: ÉT overlegg per ingrediens. Den
-- kan være en korpus-/utkast-id på fixture-form (f.eks. "ing-mvt-melk"), så vi bruker `text` og bevisst
-- INGEN hard FK til `ingredients`. `category` er bundet til IngredientCategory-vokabularet via en CHECK
-- (hold i synk med domeneskjemaet). Minst ett av `display_name`/`category` må være satt (et tomt
-- overlegg er meningsløst).
--
-- RLS er aktivert UTEN policyer (server-only via service_role), konsistent med øvrige admin-tabeller.

create table if not exists ingredient_display_overrides (
  ingredient_id text primary key,
  display_name  text,
  category      text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- Minst ett felt må være satt – et overlegg uten endringer skal ikke kunne lagres.
  constraint ingredient_display_overrides_not_empty
    check (display_name is not null or category is not null),
  -- Tomt visningsnavn er ikke lov (samme som domeneskjemaets `min(1)`).
  constraint ingredient_display_overrides_display_name_nonblank
    check (display_name is null or length(btrim(display_name)) > 0),
  -- Bundet til IngredientCategory-vokabularet. Hold i synk med packages/domain/src/ingredient.ts.
  constraint ingredient_display_overrides_category_vocab
    check (category is null or category in (
      'korn', 'grønnsak', 'frukt', 'belgfrukt', 'nøtter_frø', 'meieri', 'kjøtt',
      'fisk_skalldyr', 'egg', 'fett_olje', 'krydder_urter', 'sauser_smakstilsetninger',
      'tørrvarer_bakevarer', 'annet'
    ))
);
alter table ingredient_display_overrides enable row level security;

-- Idempotent: sørg for at en allerede-opprettet tabell også får defaultene.
alter table ingredient_display_overrides alter column created_at set default now();
alter table ingredient_display_overrides alter column updated_at set default now();

-- Atomisk upsert av ÉT overlegg (samtidighetstrygt – én rad, ingen les-endre-skriv). `override` er en
-- validert IngredientDisplayOverride (domeneform, camelCase); repository-laget validerer mot Zod FØR
-- kallet. SECURITY INVOKER; EXECUTE kun til service_role.
create or replace function upsert_ingredient_display_override(override jsonb)
returns void
language plpgsql
security invoker
as $$
begin
  insert into ingredient_display_overrides (
    ingredient_id, display_name, category, created_at, updated_at
  )
  values (
    override->>'ingredientId',
    case when override ? 'displayName' then override->>'displayName' else null end,
    case when override ? 'category' then override->>'category' else null end,
    now(),
    now()
  )
  on conflict (ingredient_id) do update set
    display_name = excluded.display_name,
    category     = excluded.category,
    updated_at   = now();
end;
$$;

-- Sletter ÉT overlegg (no-op hvis det ikke finnes) – tilbakestiller ingrediensen til seed-navn/-kategori.
-- SECURITY INVOKER; EXECUTE kun til service_role.
create or replace function delete_ingredient_display_override(p_ingredient_id text)
returns void
language plpgsql
security invoker
as $$
begin
  delete from ingredient_display_overrides where ingredient_id = p_ingredient_id;
end;
$$;

revoke execute on function upsert_ingredient_display_override(jsonb) from public;
grant execute on function upsert_ingredient_display_override(jsonb) to service_role;
revoke execute on function delete_ingredient_display_override(text) from public;
grant execute on function delete_ingredient_display_override(text) to service_role;
