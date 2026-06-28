-- Append-only audit-logg for review-beslutninger (ADR 0122). `review_resolutions` holder gjeldende
-- beslutning (ÉN rad per issue, upsert på issue_id); denne tabellen er det fullstendige hendelses-
-- sporet ved siden av, slik at angre (som sletter `review_resolutions`-raden) ikke lenger er sporløst
-- og overskriving (upsert) ikke mister historikk.
--
-- Append-only: vi skriver ÉN ny rad per hendelse (`applied` ved avgi/erstatt, `undone` ved angre).
-- Derfor INGEN unik på `issue_id` (motsatt av review_resolutions) – flere rader per issue er meningen.
-- Hver rad bærer et SNAPSHOT av resolusjonen hendelsen gjelder (action + valgfri input), slik at
-- loggen er lesbar uten å slå opp den (kanskje slettede) `review_resolutions`-raden.
--
-- `issue_id`/`candidate_id` er pipeline-tekst-id-er (referanser til fil-artefakter), bevisst UTEN hard
-- FK. `structured_payload` er jsonb (samme tolkning som review_resolutions).
--
-- RLS er aktivert UTEN policyer (server-only via service_role), konsistent med øvrige tabeller. Kjøres
-- MANUELT/autonomt mot DEV via migrate-supabase-development.yml. Ingen tilkobling fra repoet.

create table if not exists review_resolution_audit (
  id uuid primary key,
  issue_id text not null,
  candidate_id text,
  event text not null check (event in ('applied', 'undone')),
  action text not null check (
    action in (
      'choose_match', 'enter_data', 'borrow_data', 'set_quantity', 'incorporate_subrecipe',
      'link_subrecipe', 'edit_steps', 'remove', 'requeue', 'dismiss'
    )
  ),
  free_text text,
  structured_payload jsonb,
  reviewed_by text,
  notes text,
  recorded_at timestamptz not null
);
alter table review_resolution_audit enable row level security;

-- Oppslag per issue (historikk for ett issue) og per kandidat (historikk for én oppskrift).
create index if not exists review_resolution_audit_issue_idx
  on review_resolution_audit (issue_id);
create index if not exists review_resolution_audit_candidate_idx
  on review_resolution_audit (candidate_id);
