-- «Ikke aktuelt» for datahull (ADR 0178). Kjøres MOT DEV via GitHub Actions
-- (migrate-supabase-development.yml). Additivt og reversibelt: én ny tabell, ingen endring av data.
--
-- Én merking per hull (ingrediens + dimensjon). En agent merker et hull den ikke kan fylle som
-- «ikke aktuelt» med begrunnelse (status awaiting_review); en uavhengig kontrollør godkjenner
-- (approved) eller forkaster (raden slettes). Hele sporet (hvem, hva, når, kontrollørens begrunnelse)
-- ligger i tillegg i agentkøens oppgaveresultat og den append-only hendelsesloggen.
-- Merkingen endrer aldri tall, dekning eller skårer.
--
-- `ingredient_id` er korpus-id eller live-UUID → `text`, bevisst uten FK (som ingredient_gap_hints).
-- RLS på uten policyer (server-only via service_role), som øvrige admin- og agenttabeller.

create table if not exists ingredient_gap_not_applicable (
  ingredient_id   text not null check (length(ingredient_id) between 1 and 200),
  dimension       text not null check (dimension in ('environment', 'welfare', 'price', 'nutrition')),
  reason          text not null check (reason in ('not_relevant', 'negligible')),
  rationale       text not null check (length(rationale) between 20 and 2000),
  status          text not null default 'awaiting_review'
    check (status in ('awaiting_review', 'approved')),
  marked_by       text not null check (length(marked_by) between 1 and 120),
  marked_by_key   uuid references agent_keys (id),
  marked_at       timestamptz not null default now(),
  reviewed_by     text,
  reviewed_at     timestamptz,
  review_note     text,
  primary key (ingredient_id, dimension),
  -- En godkjent merking har alltid kontrollør, tidspunkt og begrunnelse; en ventende har ingen.
  constraint ingredient_gap_not_applicable_review_consistency check (
    (status = 'approved') = (reviewed_by is not null and reviewed_at is not null and review_note is not null)
  )
);
alter table ingredient_gap_not_applicable enable row level security;
