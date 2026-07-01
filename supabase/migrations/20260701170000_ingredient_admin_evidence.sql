-- Admin-godkjente, kildebelagte bevis per ingrediens (ADR 0113/0147). Gjør at et godkjent «fyll hull»-
-- forslag (eller annen admin-innlagt verdi) teller i skåringen LIVE – lest per forespørsel og union-et
-- inn ved siden av de kuraterte datasettene, samme «DB vinner / fall tilbake til seed»-mønster som
-- datalån (ADR 0131), live-substitusjoner og kildedyr (ADR 0131-speil). Ingen deploy/commit trengs.
--
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml). Ingen tilkobling fra repoet.
--
-- Hver rad er ÉTT validert `EvidenceItem` (domeneform, camelCase, lagret som jsonb). `id` er bevisets
-- deterministiske id (primærnøkkel, idempotent). `subject_id` (ingrediensen) + `dimension` gjør at et
-- helt sett kan byttes atomisk ved (re)godkjenning. Tallet i beviset er ALLTID deterministisk hentet av
-- kode mot en godkjent kilde (prinsipp 9) – aldri modell-produsert; admin gjør bare selve godkjenningen.
--
-- RLS er aktivert UTEN policyer (server-only via service_role), konsistent med øvrige admin-tabeller.

create table if not exists ingredient_admin_evidence (
  id           text primary key,
  subject_id   text not null,
  dimension    text not null,
  evidence     jsonb not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint ingredient_admin_evidence_dimension_vocab
    check (dimension in ('health', 'environment', 'welfare', 'price'))
);
alter table ingredient_admin_evidence enable row level security;

alter table ingredient_admin_evidence alter column created_at set default now();
alter table ingredient_admin_evidence alter column updated_at set default now();

create index if not exists ingredient_admin_evidence_subject_dimension_idx
  on ingredient_admin_evidence (subject_id, dimension);

-- Atomisk (re)godkjenning: bytt ut HELE settet for én ingrediens + dimensjon med de nye bevisene.
-- `items` er en jsonb-array av validerte EvidenceItem-er (repository-laget validerer mot Zod FØR kallet).
-- Sletter først eksisterende rader for (subject, dimension), så innsetter de nye – så et sett med færre
-- bevis ikke etterlater foreldede rader. SECURITY INVOKER; EXECUTE kun til service_role.
create or replace function replace_ingredient_admin_evidence(
  p_subject_id text,
  p_dimension text,
  items jsonb
)
returns void
language plpgsql
security invoker
as $$
declare
  item jsonb;
begin
  delete from ingredient_admin_evidence
    where subject_id = p_subject_id and dimension = p_dimension;
  for item in select * from jsonb_array_elements(items)
  loop
    -- Skriv ALLTID under kallets ingrediens + dimensjon (p_subject_id/p_dimension), aldri payloadens
    -- egne subjectId/dimension – så DB-en selv håndhever at et sett kun kan gjelde ÉN ingrediens/dimensjon
    -- (defense-in-depth; repository-laget validerer også dette). Hele beviset lagres uendret som `evidence`.
    insert into ingredient_admin_evidence (id, subject_id, dimension, evidence, created_at, updated_at)
    values (
      item->>'id',
      p_subject_id,
      p_dimension,
      item,
      now(),
      now()
    )
    on conflict (id) do update set
      subject_id = excluded.subject_id,
      dimension  = excluded.dimension,
      evidence   = excluded.evidence,
      updated_at = now();
  end loop;
end;
$$;

-- Fjerner alle admin-bevis for én ingrediens + dimensjon (angre en godkjenning). No-op hvis ingen finnes.
create or replace function delete_ingredient_admin_evidence_for(
  p_subject_id text,
  p_dimension text
)
returns void
language plpgsql
security invoker
as $$
begin
  delete from ingredient_admin_evidence
    where subject_id = p_subject_id and dimension = p_dimension;
end;
$$;

revoke execute on function replace_ingredient_admin_evidence(text, text, jsonb) from public;
grant execute on function replace_ingredient_admin_evidence(text, text, jsonb) to service_role;
revoke execute on function delete_ingredient_admin_evidence_for(text, text) from public;
grant execute on function delete_ingredient_admin_evidence_for(text, text) to service_role;
