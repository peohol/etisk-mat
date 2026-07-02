-- ADR 0150: bilder for oppskrifter og ingredienser. Kjøres MOT DEV via GitHub Actions
-- (migrate-supabase-development.yml). Ingen tilkobling fra repoet.
--
-- Selve bildefilene bor i Supabase Storage (bucket `entity-images`, offentlig lesing – opprettes
-- nederst i denne migrasjonen). Denne tabellen er METADATA-raden som knytter ETT bilde til én
-- entitet (oppskrift eller ingrediens): hvor filen ligger, dimensjoner, alt-tekst og opphav
-- (manuell admin-opplasting nå; KI-generering via run-type `image_generation` senere – et
-- KI-generert bilde krever provenance_run_id og publiseres aldri uten admin-godkjenning).
--
-- `entity_id` er fixture-id (`recipe-eggerore` / `ing-mvt-egg`) – samme overleggs-nøkkel som
-- recipe_overrides/ingredient_gap_hints («DB vinner»), bevisst INGEN hard FK.
-- `(entity_type, entity_id)` er primærnøkkel: ETT bilde per entitet i v1 (hero-bildet).
-- RLS på uten policyer (server-only via service_role), konsistent med øvrige admin-tabeller.

create table if not exists entity_images (
  entity_type       text not null,
  entity_id         text not null,
  storage_path      text not null,
  alt_text          text,
  width             integer not null,
  height            integer not null,
  source_kind       text not null,
  uploaded_by       text,
  provenance_run_id text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  primary key (entity_type, entity_id),
  constraint entity_images_entity_type_check
    check (entity_type in ('recipe', 'ingredient')),
  constraint entity_images_source_kind_check
    check (source_kind in ('manual_upload', 'ai_generated')),
  -- Et KI-generert bilde MÅ være sporbart til agent-kjøringen (speiler domenets discriminated union).
  constraint entity_images_ai_has_provenance
    check (source_kind <> 'ai_generated' or provenance_run_id is not null),
  constraint entity_images_dimensions_check
    check (width > 0 and height > 0)
);
alter table entity_images enable row level security;

-- Idempotent defense-in-depth for defaults på en ev. allerede-opprettet tabell.
alter table entity_images alter column created_at set default now();
alter table entity_images alter column updated_at set default now();

-- Atomisk upsert av ÉN bilderad (samtidighetstrygt – én rad, ingen les-endre-skriv). `image` er en
-- validert EntityImage (domeneform, camelCase, kilden flatet ut av repository-laget FØR kallet).
-- SECURITY INVOKER; EXECUTE kun til service_role.
create or replace function upsert_entity_image(image jsonb)
returns void
language plpgsql
security invoker
as $$
begin
  insert into entity_images (
    entity_type, entity_id, storage_path, alt_text, width, height,
    source_kind, uploaded_by, provenance_run_id, created_at, updated_at
  )
  values (
    image->>'entityType',
    image->>'entityId',
    image->>'storagePath',
    case when image ? 'altText' then image->>'altText' else null end,
    (image->>'width')::integer,
    (image->>'height')::integer,
    image->>'sourceKind',
    case when image ? 'uploadedBy' then image->>'uploadedBy' else null end,
    case when image ? 'provenanceRunId' then image->>'provenanceRunId' else null end,
    now(),
    now()
  )
  on conflict (entity_type, entity_id) do update set
    storage_path      = excluded.storage_path,
    alt_text          = excluded.alt_text,
    width             = excluded.width,
    height            = excluded.height,
    source_kind       = excluded.source_kind,
    uploaded_by       = excluded.uploaded_by,
    provenance_run_id = excluded.provenance_run_id,
    updated_at        = now();
end;
$$;

-- Sletter ÉN bilderad (admin fjerner bildet). No-op hvis den ikke finnes. Selve Storage-objektet
-- ryddes best-effort av app-laget. SECURITY INVOKER; service_role.
create or replace function delete_entity_image(p_entity_type text, p_entity_id text)
returns void
language plpgsql
security invoker
as $$
begin
  delete from entity_images
    where entity_type = p_entity_type and entity_id = p_entity_id;
end;
$$;

revoke execute on function upsert_entity_image(jsonb) from public;
grant execute on function upsert_entity_image(jsonb) to service_role;
revoke execute on function delete_entity_image(text, text) from public;
grant execute on function delete_entity_image(text, text) to service_role;

-- Storage-bucket for bildefilene: offentlig LESING (bildene er publisert innhold uten noe sensitivt),
-- all SKRIVING kun server-side via service_role (ingen storage-policyer ⇒ anon/authenticated kan ikke
-- laste opp/endre/slette). Betinget: migrasjons-CI kjører mot ren Postgres uten `storage`-skjemaet,
-- der hopper vi over (bucketen finnes kun i ekte Supabase-miljøer).
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public)
    values ('entity-images', 'entity-images', true)
    on conflict (id) do update set public = true;
  end if;
end;
$$;
