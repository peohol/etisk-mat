-- Fase 5 (omdefinert 2026-07-01): «Fyll hull»-flyten. Kjøres MOT DEV via GitHub Actions
-- (migrate-supabase-development.yml). Ingen tilkobling fra repoet.
--
-- Bakgrunn: systemet KJENNER hullene automatisk (deterministisk: hvilke av næring/miljø/velferd/pris
-- som mangler per ingrediens). Admin trenger derfor ikke «melde inn at noe mangler» – i stedet knytter
-- admin en KOMMENTAR og/eller KILDE-LENKE til et bestemt hull og sender det til agent-innboksen for
-- agentisk gjennomgang. Denne tabellen er den persistable «hint»-en (kø nå; agent-kjøring kobles på
-- senere). Et hull regnes håndtert automatisk når dataen finnes; `dismissed` skjuler et ikke-relevant hull.
--
-- Et FØRSTE forsøk (manuell «meld inn mangler», tabell `ingredient_data_gap_reports`) ble forkastet
-- etter repo-eier-tilbakemelding – vi rydder den bort her om den finnes fra en tidligere DEV-kjøring.
--
-- `ingredient_id` er korpus-/utkast-id (fixture-form, f.eks. `ing-mvt-egg`) ELLER live-UUID → `text`,
-- bevisst INGEN hard FK. `(ingredient_id, dimension)` er primærnøkkel: ÉN hint per hull. RLS på uten
-- policyer (server-only via service_role), konsistent med øvrige admin-tabeller.

-- Rydd bort det forkastede første forsøket (idempotent).
drop function if exists upsert_ingredient_data_gap_report(jsonb);
drop function if exists set_ingredient_data_gap_report_status(text, text, text);
drop table if exists ingredient_data_gap_reports;

create table if not exists ingredient_gap_hints (
  ingredient_id text not null,
  dimension     text not null,
  comment       text,
  source_url    text,
  status        text not null default 'submitted',
  submitted_by  text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (ingredient_id, dimension),
  constraint ingredient_gap_hints_dimension_check
    check (dimension in ('environment', 'welfare', 'price', 'nutrition')),
  constraint ingredient_gap_hints_status_check
    check (status in ('submitted', 'dismissed')),
  -- En submitted hint må ha kommentar og/eller kilde (speiler domenets superRefine).
  constraint ingredient_gap_hints_submitted_has_content
    check (status <> 'submitted' or comment is not null or source_url is not null)
);
alter table ingredient_gap_hints enable row level security;

-- Idempotent defense-in-depth for defaults på en ev. allerede-opprettet tabell.
alter table ingredient_gap_hints alter column status set default 'submitted';
alter table ingredient_gap_hints alter column created_at set default now();
alter table ingredient_gap_hints alter column updated_at set default now();

-- Atomisk upsert av ÉN hint (samtidighetstrygt – én rad, ingen les-endre-skriv). `hint` er en validert
-- IngredientGapHint (domeneform, camelCase); repository-laget validerer mot Zod FØR kallet.
-- SECURITY INVOKER; EXECUTE kun til service_role.
create or replace function upsert_ingredient_gap_hint(hint jsonb)
returns void
language plpgsql
security invoker
as $$
begin
  insert into ingredient_gap_hints (
    ingredient_id, dimension, comment, source_url, status, submitted_by, created_at, updated_at
  )
  values (
    hint->>'ingredientId',
    hint->>'dimension',
    case when hint ? 'comment' then hint->>'comment' else null end,
    case when hint ? 'sourceUrl' then hint->>'sourceUrl' else null end,
    coalesce(hint->>'status', 'submitted'),
    case when hint ? 'submittedBy' then hint->>'submittedBy' else null end,
    now(),
    now()
  )
  on conflict (ingredient_id, dimension) do update set
    comment      = excluded.comment,
    source_url   = excluded.source_url,
    status       = excluded.status,
    submitted_by = excluded.submitted_by,
    updated_at   = now();
end;
$$;

-- Sletter ÉN hint (admin trekker tilbake). No-op hvis den ikke finnes. SECURITY INVOKER; service_role.
create or replace function delete_ingredient_gap_hint(p_ingredient_id text, p_dimension text)
returns void
language plpgsql
security invoker
as $$
begin
  delete from ingredient_gap_hints
    where ingredient_id = p_ingredient_id and dimension = p_dimension;
end;
$$;

revoke execute on function upsert_ingredient_gap_hint(jsonb) from public;
grant execute on function upsert_ingredient_gap_hint(jsonb) to service_role;
revoke execute on function delete_ingredient_gap_hint(text, text) from public;
grant execute on function delete_ingredient_gap_hint(text, text) to service_role;
