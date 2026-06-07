-- Fase 8B-2A: source_snapshots og evidence_items.
-- Kjøres MANUELT mot et Supabase-prosjekt (se supabase/README.md). Ingen tilkobling fra repoet.
-- Forutsetter at 20260607120000_source_records.sql allerede er kjørt.

-- Snapshot-spesifikk provenance (speiler SourceMetadata). Refererer kilderegisteret.
create table if not exists source_snapshots (
  id uuid primary key,
  source_record_id uuid references source_records(id),
  source_type text not null
    check (source_type in ('scientific_publication','database','official_guideline','manufacturer','manual_entry','other')),
  title text not null,
  url text,
  publisher text,
  authors text[],
  published_at date,
  retrieved_at timestamptz not null,
  retrieval_method text not null default 'manual'
    check (retrieval_method in ('manual','api','file_import','other')),
  reliability_tier text not null default 'unknown'
    check (reliability_tier in ('high','medium','low','unknown')),
  source_version text,
  snapshot_hash text,
  license text,
  notes text
);

-- Trygg default: kun service-role (server-side) har tilgang inntil auth/RLS-fase.
alter table source_snapshots enable row level security;

-- Enkeltstående bevis/datapunkt (speiler EvidenceItem). Refererer et snapshot.
create table if not exists evidence_items (
  id uuid primary key,
  -- Polymorft subjekt: bevisst UTEN hard FK i denne fasen.
  subject_type text check (subject_type in ('ingredient','recipe')),
  subject_id uuid,
  claim text not null,
  dimension text
    check (dimension in ('health','environment','welfare','ethics','price','availability','hedonism')),
  value double precision,
  value_unit text
    check (value_unit in ('g','mg','µg','kcal','kJ','g_protein','g_fat','g_carbohydrate','g_fiber','g_salt','kg_co2e','l_water','m2_land','nok','unknown')),
  value_unit_text text,
  value_basis text
    check (value_basis in ('per_100g','per_kg','per_serving','per_item','absolute')),
  source_snapshot_id uuid not null references source_snapshots(id),
  confidence double precision not null check (confidence between 0 and 1),
  retrieved_at timestamptz not null,
  notes text,
  -- Speiler Zod-refine: tallbevis krever enhet og grunnlag.
  constraint evidence_items_value_requires_unit_basis check (
    value is null or (value_unit is not null and value_basis is not null)
  )
);

alter table evidence_items enable row level security;

create index if not exists evidence_items_source_snapshot_id_idx on evidence_items (source_snapshot_id);
create index if not exists evidence_items_subject_idx on evidence_items (subject_type, subject_id);
