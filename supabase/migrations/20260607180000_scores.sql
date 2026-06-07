-- Fase 8B-2C-ii-b: scores. Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.
--
-- Domenets Score har ingen egen id; databasen bruker en uuid PK. Repository-laget pakker
-- Score i en ScoreRecord ({ id, score, provenanceRunId? }) – se ADR 0017.
-- subject_id er polymorf (ingrediens/oppskrift) og har bevisst INGEN hard FK i denne fasen;
-- UUID-format håndheves i repository-laget. provenance_run_id er en valgfri FK.

create table if not exists scores (
  id uuid primary key,
  subject_type text not null check (subject_type in ('ingredient','recipe')),
  subject_id uuid not null,
  dimension text not null
    check (dimension in ('health','environment','welfare','ethics','price','availability','hedonism')),
  basis text not null check (basis in ('per_serving','per_100g','total','unspecified')),
  value double precision not null check (value between 0 and 100),
  confidence double precision not null check (confidence between 0 and 1),
  formula_version text not null,
  data_version text,
  computed_at timestamptz not null,
  explanation jsonb not null,
  is_example_data boolean not null default false,
  provenance_run_id uuid references provenance_runs(id),
  created_at timestamptz not null default now()
);
alter table scores enable row level security;

create index if not exists scores_subject_idx on scores (subject_type, subject_id);
create index if not exists scores_provenance_run_idx on scores (provenance_run_id);
