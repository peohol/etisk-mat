-- Fase 8 (ADR 0130): deklarativt datalån mellom ingredienser – redigerbart register i databasen.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml). Ingen tilkobling fra repoet.
--
-- Bakgrunn: et datalån (IngredientDataBorrow, ADR 0130) lar en ingrediens som mangler egen NÆRING
-- og/eller TETTHET i Matvaretabellen låne disse fra en lignende korpus-ingrediens, definert ÉN gang og
-- gjeldende i ALLE oppskrifter (web + worker). Kun næring + tetthet – IKKE miljø/dyrevelferd. Lånene var
-- et kuratert KODE-register (`INGREDIENT_DATA_BORROWS`); denne tabellen gjør dem redigerbare uten kode
-- via admin-UI. Samme «DB vinner, fall tilbake til seed»-mønster som live-substitusjoner/-vurderinger.
--
-- `ingredient_id` er LÅNTAKEREN og primærnøkkel: ÉT lån per ingrediens. Låntaker kan være et
-- pipeline-utkast (lesbar id, f.eks. "ing-limesaft"), så vi bruker `text` og bevisst INGEN hard FK til
-- `ingredients` (utkast er ikke nødvendigvis Supabase-rader). Utlånerne (`nutrition_from_id`/
-- `density_from_id`) er korpus-ingrediens-id-er; at de FAKTISK finnes i korpuset håndheves app-side
-- (repository-laget), slik kode-registeret gjør i dag, for sporbarhet («lånt fra X»-lenken).
--
-- RLS er aktivert UTEN policyer (server-only via service_role), konsistent med øvrige admin-tabeller.

create table if not exists ingredient_data_borrows (
  ingredient_id     text primary key,
  nutrition_from_id text,
  density_from_id   text,
  rationale         text not null,
  -- Row-metadata eies av DB-en, ikke av payloaden: domeneobjektet `IngredientDataBorrow` har bevisst
  -- INGEN timestamp-felter (det er et rent verdiobjekt, ikke en lagret entitet som `IngredientSubstitution`),
  -- så RPC-en setter disse med `now()`. `default now()` er defense-in-depth for ev. direkte innsetting.
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- Minst én utlåner (speiler domenets superRefine).
  constraint ingredient_data_borrows_at_least_one_lender
    check (nutrition_from_id is not null or density_from_id is not null),
  -- Ingen selv-lån (en NULL-utlåner gir `unknown` og passerer trygt – det betyr «låner ikke dette»).
  constraint ingredient_data_borrows_no_self_borrow
    check (ingredient_id <> nutrition_from_id and ingredient_id <> density_from_id)
);
alter table ingredient_data_borrows enable row level security;

-- Idempotent: sørg for at en allerede-opprettet tabell (DEV fra første kjøring) også får defaultene,
-- siden `create table if not exists` over ikke endrer en eksisterende tabell.
alter table ingredient_data_borrows alter column created_at set default now();
alter table ingredient_data_borrows alter column updated_at set default now();

-- Atomisk upsert av ÉT lån (samtidighetstrygt – én rad, ingen les-endre-skriv). `borrow` er en validert
-- IngredientDataBorrow (domeneform, camelCase); repository-laget validerer mot Zod + korpus FØR kallet.
-- Domeneobjektet har INGEN timestamps, så DB-en setter `created_at`/`updated_at` med `now()` (stabil per
-- transaksjon). SECURITY INVOKER; EXECUTE kun til service_role.
create or replace function upsert_ingredient_data_borrow(borrow jsonb)
returns void
language plpgsql
security invoker
as $$
begin
  insert into ingredient_data_borrows (
    ingredient_id, nutrition_from_id, density_from_id, rationale, created_at, updated_at
  )
  values (
    borrow->>'ingredientId',
    case when borrow ? 'nutritionFromId' then borrow->>'nutritionFromId' else null end,
    case when borrow ? 'densityFromId' then borrow->>'densityFromId' else null end,
    borrow->>'rationale',
    now(),
    now()
  )
  on conflict (ingredient_id) do update set
    nutrition_from_id = excluded.nutrition_from_id,
    density_from_id   = excluded.density_from_id,
    rationale         = excluded.rationale,
    updated_at        = now();
end;
$$;

-- Sletter ÉT lån (no-op hvis det ikke finnes). SECURITY INVOKER; EXECUTE kun til service_role.
create or replace function delete_ingredient_data_borrow(p_ingredient_id text)
returns void
language plpgsql
security invoker
as $$
begin
  delete from ingredient_data_borrows where ingredient_id = p_ingredient_id;
end;
$$;

revoke execute on function upsert_ingredient_data_borrow(jsonb) from public;
grant execute on function upsert_ingredient_data_borrow(jsonb) to service_role;
revoke execute on function delete_ingredient_data_borrow(text) from public;
grant execute on function delete_ingredient_data_borrow(text) to service_role;
