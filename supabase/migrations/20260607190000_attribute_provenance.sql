-- Fase 8B-2C-ii-c: attribute_provenance (attributt-nivå provenance).
-- Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.
--
-- Følger domenemodellen: kolonner attribute/value/value_unit (ikke attribute_path/value_hash).
-- evidenceIds/sourceIds normaliseres til join-tabeller med FK (evidence_items / source_snapshots).
-- subject_id er polymorf (ingen FK). provenance_run_id er en valgfri FK.
-- "minst ett bevis eller én kilde" (Zod-refine) håndheves i repository-laget, ikke som CHECK.

create table if not exists attribute_provenance (
  id uuid primary key,
  subject_type text not null check (subject_type in ('ingredient','recipe')),
  subject_id uuid not null,
  attribute text not null,
  value double precision,
  value_unit text,
  confidence double precision not null check (confidence between 0 and 1),
  provenance_run_id uuid references provenance_runs(id),
  notes text,
  created_at timestamptz not null default now()
);
alter table attribute_provenance enable row level security;
create index if not exists attribute_provenance_subject_idx on attribute_provenance (subject_type, subject_id);
create index if not exists attribute_provenance_run_idx on attribute_provenance (provenance_run_id);

create table if not exists attribute_provenance_evidence (
  attribute_provenance_id uuid not null references attribute_provenance(id) on delete cascade,
  evidence_id uuid not null references evidence_items(id),
  primary key (attribute_provenance_id, evidence_id)
);
alter table attribute_provenance_evidence enable row level security;

create table if not exists attribute_provenance_sources (
  attribute_provenance_id uuid not null references attribute_provenance(id) on delete cascade,
  source_snapshot_id uuid not null references source_snapshots(id),
  primary key (attribute_provenance_id, source_snapshot_id)
);
alter table attribute_provenance_sources enable row level security;

-- Erstatter join-rader (slett + sett inn distinct). Kalles av insert/upsert.
create or replace function _replace_attribute_provenance_children(
  v_id uuid, p_evidence_ids uuid[], p_source_ids uuid[]
)
returns void
language plpgsql
security invoker
as $$
begin
  delete from attribute_provenance_evidence where attribute_provenance_id = v_id;
  delete from attribute_provenance_sources where attribute_provenance_id = v_id;

  insert into attribute_provenance_evidence (attribute_provenance_id, evidence_id)
  select v_id, e from (select distinct e from unnest(p_evidence_ids) as t(e)) d;

  insert into attribute_provenance_sources (attribute_provenance_id, source_snapshot_id)
  select v_id, e from (select distinct e from unnest(p_source_ids) as t(e)) d;
end;
$$;

create or replace function insert_attribute_provenance(record jsonb, evidence_ids uuid[], source_ids uuid[])
returns void
language plpgsql
security invoker
as $$
declare v_id uuid := (record->>'id')::uuid;
begin
  insert into attribute_provenance (
    id, subject_type, subject_id, attribute, value, value_unit, confidence,
    provenance_run_id, notes, created_at
  ) values (
    v_id, record->>'subject_type', (record->>'subject_id')::uuid, record->>'attribute',
    (record->>'value')::double precision, record->>'value_unit',
    (record->>'confidence')::double precision,
    (record->>'provenance_run_id')::uuid, record->>'notes',
    (record->>'created_at')::timestamptz
  );
  perform _replace_attribute_provenance_children(v_id, evidence_ids, source_ids);
end;
$$;

create or replace function upsert_attribute_provenance(record jsonb, evidence_ids uuid[], source_ids uuid[])
returns void
language plpgsql
security invoker
as $$
declare v_id uuid := (record->>'id')::uuid;
begin
  insert into attribute_provenance (
    id, subject_type, subject_id, attribute, value, value_unit, confidence,
    provenance_run_id, notes, created_at
  ) values (
    v_id, record->>'subject_type', (record->>'subject_id')::uuid, record->>'attribute',
    (record->>'value')::double precision, record->>'value_unit',
    (record->>'confidence')::double precision,
    (record->>'provenance_run_id')::uuid, record->>'notes',
    (record->>'created_at')::timestamptz
  )
  on conflict (id) do update set
    subject_type = excluded.subject_type,
    subject_id = excluded.subject_id,
    attribute = excluded.attribute,
    value = excluded.value,
    value_unit = excluded.value_unit,
    confidence = excluded.confidence,
    provenance_run_id = excluded.provenance_run_id,
    notes = excluded.notes,
    created_at = excluded.created_at;
  perform _replace_attribute_provenance_children(v_id, evidence_ids, source_ids);
end;
$$;

revoke execute on function _replace_attribute_provenance_children(uuid, uuid[], uuid[]) from public;
revoke execute on function insert_attribute_provenance(jsonb, uuid[], uuid[]) from public;
revoke execute on function upsert_attribute_provenance(jsonb, uuid[], uuid[]) from public;
grant execute on function _replace_attribute_provenance_children(uuid, uuid[], uuid[]) to service_role;
grant execute on function insert_attribute_provenance(jsonb, uuid[], uuid[]) to service_role;
grant execute on function upsert_attribute_provenance(jsonb, uuid[], uuid[]) to service_role;
