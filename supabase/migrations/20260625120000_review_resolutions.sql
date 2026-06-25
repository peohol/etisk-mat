-- Admins review-resolusjoner for den generaliserte review-modellen (ADR 0102). «Supabase som fasit,
-- filer som innboks»: pipelinen oppdager problemer og skriver `ReviewIssue`-er som fil-artefakter
-- under data/pipeline/; admin avgjør hvert issue via admin-flaten, og beslutningen lagres HER (ikke
-- ved JSON-redigering). Et idempotent apply-CLI rekonsilerer fil-køen mot disse beslutningene.
-- Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.
--
-- `issue_id` er ReviewIssue.id (deterministisk pipeline-tekst-id) – en referanse til fil-issuet,
-- bevisst UTEN hard FK (issues er ikke Supabase-rader). ÉN resolusjon per issue håndheves med
-- UNIQUE-constrainten + upsert på `issue_id` (ny beslutning erstatter gammel; angre = slett raden).
--
-- `structured_payload` er jsonb (f.eks. `{ "matchedIngredientId": "ing-mvt-lok" }` eller en strukturert
-- mengde) – tolkes av apply-CLI-et per handling.
--
-- RLS er aktivert UTEN policyer (server-only via service_role), konsistent med øvrige tabeller. Når
-- admin-auth kobles på, legges policyer til i en egen migrasjon.

create table if not exists review_resolutions (
  id uuid primary key,
  issue_id text not null unique,
  action text not null check (
    action in (
      'choose_match', 'enter_data', 'borrow_data', 'set_quantity', 'incorporate_subrecipe',
      'edit_steps', 'remove', 'requeue', 'dismiss'
    )
  ),
  free_text text,
  structured_payload jsonb,
  reviewed_by text,
  notes text,
  created_at timestamptz not null,
  updated_at timestamptz not null
);
alter table review_resolutions enable row level security;

create index if not exists review_resolutions_action_idx
  on review_resolutions (action);
