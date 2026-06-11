-- Brukervurderinger (1–5 stjerner per bruker per oppskrift). Datafundament for innloggede
-- brukervurderinger (ADR 0043). Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.
--
-- Vedtatte regler (ADR 0036/0043): kun registrerte brukere kan vurdere, og ÉN vurdering per bruker
-- per oppskrift (ny erstatter gammel). «Én per (bruker, oppskrift)» håndheves med UNIQUE-constrainten
-- + upsert på (user_id, recipe_id). recipe_id har FK mot recipes(id) ON DELETE CASCADE (som de øvrige
-- oppskrift-eide tabellene), slik at stemmer ikke kan bli foreldreløse. user_id er derimot polymorf
-- mot et fremtidig auth-bruker-id og har bevisst INGEN hard FK i denne fasen (UUID-format håndheves i
-- repository-laget), som scores.subject_id.
--
-- RLS er aktivert UTEN policyer (server-only via service_role), konsistent med øvrige tabeller. Når
-- Supabase Auth kobles på, legges per-bruker-policyer til (auth.uid() = user_id for skriv; aggregat
-- via SECURITY DEFINER-funksjon) i en egen migrasjon – se ADR 0043.

create table if not exists user_ratings (
  id uuid primary key,
  recipe_id uuid not null references recipes(id) on delete cascade,
  user_id uuid not null,
  stars integer not null check (stars between 1 and 5),
  is_example_data boolean not null default false,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  unique (user_id, recipe_id)
);
alter table user_ratings enable row level security;

create index if not exists user_ratings_recipe_idx on user_ratings (recipe_id);
