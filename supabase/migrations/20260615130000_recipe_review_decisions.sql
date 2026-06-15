-- Admin-review-beslutninger for oppskrifts-import-køen (ADR 0082). «Supabase som fasit, filer som
-- innboks»: pipelinen stopper kandidater med status `needs_review` (publiseringsgaten holdt dem
-- tilbake); admin avgjør hver kandidat via admin-flaten, og avgjørelsen lagres HER (ikke ved
-- JSON-redigering). Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.
--
-- `candidate_id` er pipeline-kandidatens id (RecipeCandidate.id, UUID i produksjon) – en referanse
-- til fil-køen, bevisst UTEN hard FK (kandidatene er ikke Supabase-rader). ÉN beslutning per kandidat
-- håndheves med UNIQUE-constrainten + upsert på `candidate_id` (ny avgjørelse erstatter gammel).
--
-- RLS er aktivert UTEN policyer (server-only via service_role), konsistent med øvrige tabeller. Når
-- admin-auth kobles på, legges policyer til i en egen migrasjon.

create table if not exists recipe_review_decisions (
  id uuid primary key,
  candidate_id text not null unique,
  decision text not null check (decision in ('approved', 'rejected')),
  reviewed_by text,
  notes text,
  created_at timestamptz not null,
  updated_at timestamptz not null
);
alter table recipe_review_decisions enable row level security;

create index if not exists recipe_review_decisions_decision_idx
  on recipe_review_decisions (decision);
