-- Fase 8B-1: kilderegisteret (source_records). KUN denne tabellen i denne fasen.
-- Dette er en Supabase-migration som kjøres MANUELT mot et Supabase-prosjekt
-- (se supabase/README.md). Ingen tilkobling skjer fra repoet.

create table if not exists source_records (
  id uuid primary key,
  title text not null,
  source_type text not null
    check (source_type in ('scientific_publication','database','official_guideline','manufacturer','manual_entry','other')),
  publisher text,
  url text,
  license text,
  source_version text,
  reliability_tier text not null default 'unknown'
    check (reliability_tier in ('high','medium','low','unknown')),
  approval_status text not null default 'candidate'
    check (approval_status in ('candidate','approved','restricted','rejected')),
  allowed_use text not null default 'unknown'
    check (allowed_use in ('full','reference_only','metadata_only','restricted','unknown')),
  allowed_for_dimensions text[] not null default '{}',
  retrieval_methods_allowed text[] not null default '{}',
  update_cadence text not null default 'unknown'
    check (update_cadence in ('static','periodic','continuous','unknown')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Speiler Zod-invarianten: approved krever lisens, konkret allowedUse og minst én dimensjon.
  -- Merk: cardinality() gir 0 på tom array; array_length(arr,1) gir NULL og fanges ikke av CHECK.
  constraint source_records_approved_requires_assessment check (
    approval_status <> 'approved'
    or (license is not null and allowed_use <> 'unknown' and cardinality(allowed_for_dimensions) > 0)
  )
);

-- Trygg default: aktiver RLS uten policyer. Da har verken anon eller authenticated
-- tilgang; kun service-role (server-side, omgår RLS) kan lese/skrive. Reelle
-- RLS-policyer defineres i en egen auth/RLS-fase.
alter table source_records enable row level security;
