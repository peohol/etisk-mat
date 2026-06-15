-- Admin-overlegg for å skjule/slette oppskrifter (ADR 0085). Oppskriftene som vises i appen leses
-- fra bundlet JSON (ADR 0070/0071), ikke fra en levende oppskriftstabell, så «skjul/slett» kan ikke
-- redigere en oppskriftsrad. I stedet lagrer vi én liten overleggspost per oppskrift som filtreres
-- bort ved visning: 'hidden' (reversibelt – kan gjenopprettes) eller 'deleted' (permanent, kan ikke
-- gjenopprettes fra flaten).
--
-- `recipe_slug` er den bundlede oppskriftens slug (tekst, referanse UTEN hard fremmednøkkel –
-- oppskriftene er ikke Supabase-rader, jf. ADR 0081). Én post per oppskrift (primærnøkkel), upsert
-- på slug (en ny tilstand erstatter den forrige).
--
-- RLS er aktivert UTEN policyer (server-only via service_role), konsistent med øvrige admin-tabeller
-- (f.eks. ingredient_review_decisions). Når admin-auth kobles på, legges policyer til i en egen
-- migrasjon. Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.

create table if not exists recipe_admin_state (
  recipe_slug text primary key,
  state text not null check (state in ('hidden', 'deleted')),
  reviewed_by text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table recipe_admin_state enable row level security;

create index if not exists recipe_admin_state_state_idx on recipe_admin_state (state);
