-- Admin-review-beslutninger for ingrediens-import-køen (ADR 0062). «Supabase som fasit, filer som
-- innboks»: pipelinen produserer ingrediens-utkast som filer; admin avgjør hvert utkast via
-- admin-flaten, og avgjørelsen lagres HER (ikke ved JSON-redigering). Kjøres MANUELT etter tidligere
-- migrasjoner. Ingen tilkobling fra repoet.
--
-- `ingredient_id` er pipeline-utkastets lesbare id (tekst, f.eks. "ing-vann") – en referanse til
-- fil-køen, bevisst UTEN hard FK (utkastene er ikke Supabase-rader). ÉN beslutning per ingrediens
-- håndheves med UNIQUE-constrainten + upsert på `ingredient_id` (ny avgjørelse erstatter gammel).
--
-- RLS er aktivert UTEN policyer (server-only via service_role), konsistent med øvrige tabeller. Når
-- admin-auth kobles på, legges policyer til i en egen migrasjon.

create table if not exists ingredient_review_decisions (
  id uuid primary key,
  ingredient_id text not null unique,
  decision text not null check (decision in ('approved_new', 'matched_existing', 'rejected')),
  matched_ingredient_id text,
  reviewed_by text,
  notes text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  -- matched_ingredient_id må følge avgjørelsen: satt KUN ved matched_existing.
  constraint ingredient_review_decisions_match_pairing check (
    (decision = 'matched_existing' and matched_ingredient_id is not null)
    or (decision <> 'matched_existing' and matched_ingredient_id is null)
  )
);
alter table ingredient_review_decisions enable row level security;

create index if not exists ingredient_review_decisions_decision_idx
  on ingredient_review_decisions (decision);
