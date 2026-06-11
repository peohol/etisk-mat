-- Innlogget brukerlag: user_preferences + favorites (ADR 0046). Kjøres MANUELT etter tidligere
-- migrasjoner. Ingen tilkobling fra repoet.
--
-- UserProfile trenger INGEN egen tabell – Supabase Auth forvalter auth.users (id + e-post). Vi lagrer
-- kun preferanser og favoritter knyttet til user_id (= auth.users.id), polymorft uten hard FK i denne
-- fasen (UUID-format håndheves i repository-laget), som user_ratings.user_id / scores.subject_id.
--
-- RLS er aktivert UTEN policyer (server-only via service_role), konsistent med user_ratings. Per-bruker-
-- policyer (auth.uid() = user_id) legges til i egen migrasjon når Supabase Auth kobles på (ellers ville
-- auth.uid() brutt plain-Postgres-CI). Se ADR 0046/auth-sporet.

-- Én preferanse-rad per bruker (user_id som PK). Filtre og ingrediens-preferanser som jsonb.
create table if not exists user_preferences (
  user_id uuid primary key,
  recipe_filters jsonb not null,
  ingredient_preferences jsonb not null,
  updated_at timestamptz not null
);
alter table user_preferences enable row level security;

-- Favoritter: oppskrift eller ingrediens. subject_id er polymorf (ingen hard FK i denne fasen).
create table if not exists favorites (
  id uuid primary key,
  user_id uuid not null,
  kind text not null check (kind in ('recipe', 'ingredient')),
  subject_id uuid not null,
  created_at timestamptz not null,
  unique (user_id, kind, subject_id)
);
alter table favorites enable row level security;

create index if not exists favorites_user_idx on favorites (user_id);
