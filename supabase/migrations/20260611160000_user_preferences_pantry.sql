-- Legger til pantry (lagret «hva har jeg»-utvalg) på user_preferences (ADR 0046/0048). Kjøres MANUELT.
-- Ingen tilkobling fra repoet. jsonb-array av ingrediens-id-er; default tom.

alter table user_preferences
  add column if not exists pantry_ingredient_ids jsonb not null default '[]'::jsonb;
