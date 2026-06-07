-- Fase 8B-2B: ingredients, ingredient_evidence (koblingstabell) og ingredient_aliases.
-- Kjøres MANUELT mot et Supabase-prosjekt (se supabase/README.md). Ingen tilkobling fra repoet.
-- Forutsetter at tidligere migrasjoner (source_records, source_snapshots, evidence_items) er kjørt.

create table if not exists ingredients (
  id uuid primary key,
  canonical_name text not null,
  slug text not null unique,
  category text not null
    check (category in ('korn','grønnsak','frukt','belgfrukt','nøtter_frø','meieri','kjøtt','fisk_skalldyr','egg','fett_olje','krydder_urter','annet')),
  density_gram_per_ml double precision check (density_gram_per_ml > 0),
  gram_per_piece double precision check (gram_per_piece > 0),
  description text,
  status text not null default 'draft' check (status in ('draft','needs_review','published')),
  is_example_data boolean not null default false,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  -- Speiler Zod-invariant (entitetsnivå). "Publisert krever bevis" spenner over
  -- ingredient_evidence og håndheves i repository-laget, ikke som CHECK her.
  constraint ingredients_published_not_example check (status <> 'published' or is_example_data = false)
);
alter table ingredients enable row level security;

-- Kobling ingrediens <-> bevis (evidenceIds i domenet).
create table if not exists ingredient_evidence (
  ingredient_id uuid not null references ingredients(id) on delete cascade,
  evidence_id uuid not null references evidence_items(id) on delete cascade,
  primary key (ingredient_id, evidence_id)
);
alter table ingredient_evidence enable row level security;

create table if not exists ingredient_aliases (
  id uuid primary key,
  ingredient_id uuid not null references ingredients(id) on delete cascade,
  alias text not null,
  locale text not null default 'nb-NO',
  source_snapshot_id uuid references source_snapshots(id)
);
alter table ingredient_aliases enable row level security;

create index if not exists ingredient_evidence_evidence_id_idx on ingredient_evidence (evidence_id);
create index if not exists ingredient_aliases_ingredient_id_idx on ingredient_aliases (ingredient_id);
