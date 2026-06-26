-- Admin-innsendte oppskriftskandidater – pipeline-innboksen (ADR 0110, fase 1 av visjonen i
-- docs/architecture/pipeline-admin-vision.md). Admin limer inn/skriver en oppskrift i fritekst på
-- admin-flaten; innsendingen lagres HER (ikke som runtime-fil – Vercel-FS er read-only – og ikke ved
-- JSON-redigering). En ubehandlet kandidat med provenance, klar til at pipelinen plukker den opp i et
-- senere steg.
--
-- Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.
--
-- `raw_text` gjengis uendret (ingen tolkning her – det er pipelinens ekstraksjons-/standardiseringssteg).
-- `status`: inbox (nettopp innsendt) → queued (overlevert pipeline) / discarded (forkastet av admin).
--
-- RLS er aktivert UTEN policyer (server-only via service_role), konsistent med øvrige admin-tabeller.
-- Når admin-auth kobles på som DB-policy, legges policyer til i en egen migrasjon.

create table if not exists recipe_submissions (
  id uuid primary key,
  raw_text text not null,
  source_title text,
  source_url text,
  submitted_by text,
  note text,
  status text not null default 'inbox' check (status in ('inbox', 'queued', 'discarded')),
  created_at timestamptz not null,
  updated_at timestamptz not null
);
alter table recipe_submissions enable row level security;

create index if not exists recipe_submissions_status_idx
  on recipe_submissions (status);
create index if not exists recipe_submissions_created_at_idx
  on recipe_submissions (created_at desc);
