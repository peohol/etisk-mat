-- Fase 8B-2C-ii-a: pipeline-provenance som eget lag.
-- Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.
--
-- ProvenanceRun er et dypt aggregat: run -> steps (hvert kan ha en output) + run-nivå outputs,
-- pluss kilde-/bevis-referanser. Lagring skjer atomisk via RPC. sourceIds/evidenceIds er
-- normalisert til join-tabeller med FK. AgentOutput.storedEntityIds er polymorfe referanser
-- (kan peke på ulike entitetstyper) og lagres derfor som uuid[] UTEN FK (jf. subject_id).
-- jsonb brukes for promptVersion/modelRef/inputSnapshot (små referanseobjekter, lagret som de er).

create table if not exists provenance_runs (
  id uuid primary key,
  run_type text not null
    check (run_type in ('recipe_import','recipe_standardization','ingredient_extraction','evidence_review','scoring')),
  status text not null default 'draft' check (status in ('draft','succeeded','failed','needs_review')),
  created_by text not null check (created_by in ('human','agent','system')),
  started_at timestamptz not null,
  completed_at timestamptz,
  prompt_version jsonb,
  model_ref jsonb,
  input_hash text,
  output_hash text,
  input_snapshot jsonb,
  confidence double precision check (confidence between 0 and 1),
  errors text[] not null default '{}',
  warnings text[] not null default '{}',
  notes text,
  constraint provenance_runs_succeeded_requires_output_hash check (status <> 'succeeded' or output_hash is not null)
);
alter table provenance_runs enable row level security;

create table if not exists agent_steps (
  id uuid primary key,
  provenance_run_id uuid not null references provenance_runs(id) on delete cascade,
  step_type text not null
    check (step_type in ('source_review','extraction','translation','unit_conversion','validation','scoring','critique')),
  status text not null default 'pending'
    check (status in ('pending','succeeded','failed','skipped','needs_review')),
  started_at timestamptz,
  completed_at timestamptz,
  input jsonb,
  confidence double precision check (confidence between 0 and 1),
  errors text[] not null default '{}',
  warnings text[] not null default '{}',
  notes text,
  position integer not null
);
alter table agent_steps enable row level security;
create index if not exists agent_steps_run_idx on agent_steps (provenance_run_id, position);

create table if not exists agent_outputs (
  id uuid primary key default gen_random_uuid(),
  provenance_run_id uuid not null references provenance_runs(id) on delete cascade,
  agent_step_id uuid references agent_steps(id) on delete cascade,
  position integer not null default 0,
  schema_name text not null,
  schema_version text not null,
  validated boolean not null default false,
  validation_errors text[] not null default '{}',
  output_hash text,
  stored_entity_ids uuid[] not null default '{}',
  -- Speiler Zod-refine: lagrede entiteter krever validated = true.
  constraint agent_outputs_stored_requires_validated check (cardinality(stored_entity_ids) = 0 or validated)
);
alter table agent_outputs enable row level security;
create index if not exists agent_outputs_run_idx on agent_outputs (provenance_run_id, position);
create index if not exists agent_outputs_step_idx on agent_outputs (agent_step_id);

create table if not exists provenance_run_sources (
  provenance_run_id uuid not null references provenance_runs(id) on delete cascade,
  source_snapshot_id uuid not null references source_snapshots(id),
  primary key (provenance_run_id, source_snapshot_id)
);
alter table provenance_run_sources enable row level security;

create table if not exists provenance_run_evidence (
  provenance_run_id uuid not null references provenance_runs(id) on delete cascade,
  evidence_id uuid not null references evidence_items(id),
  primary key (provenance_run_id, evidence_id)
);
alter table provenance_run_evidence enable row level security;

-- Hjelper: jsonb-array (eller null) -> text[] med bevart rekkefølge.
create or replace function jsonb_to_text_array(j jsonb)
returns text[]
language sql
immutable
as $$
  select coalesce(array_agg(value order by ord), '{}'::text[])
  from jsonb_array_elements_text(coalesce(j, '[]'::jsonb)) with ordinality as t(value, ord);
$$;

-- Erstatter alle barn-rader for en kjøring (slett + sett inn). Kalles av insert/upsert.
create or replace function _replace_provenance_children(
  v_id uuid, p_steps jsonb, p_run_outputs jsonb, p_source_ids uuid[], p_evidence_ids uuid[]
)
returns void
language plpgsql
security invoker
as $$
declare
  rec record;
  v_step_id uuid;
begin
  delete from agent_outputs where provenance_run_id = v_id;
  delete from agent_steps where provenance_run_id = v_id;
  delete from provenance_run_sources where provenance_run_id = v_id;
  delete from provenance_run_evidence where provenance_run_id = v_id;

  insert into provenance_run_sources (provenance_run_id, source_snapshot_id)
  select v_id, e from (select distinct e from unnest(p_source_ids) as t(e)) d;

  insert into provenance_run_evidence (provenance_run_id, evidence_id)
  select v_id, e from (select distinct e from unnest(p_evidence_ids) as t(e)) d;

  for rec in
    select step, ord from jsonb_array_elements(coalesce(p_steps, '[]'::jsonb)) with ordinality as t(step, ord)
  loop
    v_step_id := (rec.step->>'id')::uuid;
    insert into agent_steps (
      id, provenance_run_id, step_type, status, started_at, completed_at,
      input, confidence, errors, warnings, notes, position
    ) values (
      v_step_id, v_id,
      rec.step->>'step_type',
      rec.step->>'status',
      (rec.step->>'started_at')::timestamptz,
      (rec.step->>'completed_at')::timestamptz,
      rec.step->'input',
      (rec.step->>'confidence')::double precision,
      jsonb_to_text_array(rec.step->'errors'),
      jsonb_to_text_array(rec.step->'warnings'),
      rec.step->>'notes',
      (rec.ord - 1)::integer
    );

    if jsonb_typeof(rec.step->'output') = 'object' then
      insert into agent_outputs (
        provenance_run_id, agent_step_id, position, schema_name, schema_version,
        validated, validation_errors, output_hash, stored_entity_ids
      ) values (
        v_id, v_step_id, 0,
        rec.step->'output'->>'schema_name',
        rec.step->'output'->>'schema_version',
        coalesce((rec.step->'output'->>'validated')::boolean, false),
        jsonb_to_text_array(rec.step->'output'->'validation_errors'),
        rec.step->'output'->>'output_hash',
        jsonb_to_text_array(rec.step->'output'->'stored_entity_ids')::uuid[]
      );
    end if;
  end loop;

  insert into agent_outputs (
    provenance_run_id, agent_step_id, position, schema_name, schema_version,
    validated, validation_errors, output_hash, stored_entity_ids
  )
  select v_id, null, (ord - 1)::integer,
    out->>'schema_name', out->>'schema_version',
    coalesce((out->>'validated')::boolean, false),
    jsonb_to_text_array(out->'validation_errors'),
    out->>'output_hash',
    jsonb_to_text_array(out->'stored_entity_ids')::uuid[]
  from jsonb_array_elements(coalesce(p_run_outputs, '[]'::jsonb)) with ordinality as t(out, ord);
end;
$$;

create or replace function insert_provenance_run(
  run jsonb, steps jsonb, run_outputs jsonb, source_ids uuid[], evidence_ids uuid[]
)
returns void
language plpgsql
security invoker
as $$
declare v_id uuid := (run->>'id')::uuid;
begin
  insert into provenance_runs (
    id, run_type, status, created_by, started_at, completed_at, prompt_version, model_ref,
    input_hash, output_hash, input_snapshot, confidence, errors, warnings, notes
  ) values (
    v_id, run->>'run_type', run->>'status', run->>'created_by',
    (run->>'started_at')::timestamptz, (run->>'completed_at')::timestamptz,
    run->'prompt_version', run->'model_ref', run->>'input_hash', run->>'output_hash', run->'input_snapshot',
    (run->>'confidence')::double precision,
    jsonb_to_text_array(run->'errors'), jsonb_to_text_array(run->'warnings'), run->>'notes'
  );
  perform _replace_provenance_children(v_id, steps, run_outputs, source_ids, evidence_ids);
end;
$$;

create or replace function upsert_provenance_run(
  run jsonb, steps jsonb, run_outputs jsonb, source_ids uuid[], evidence_ids uuid[]
)
returns void
language plpgsql
security invoker
as $$
declare v_id uuid := (run->>'id')::uuid;
begin
  insert into provenance_runs (
    id, run_type, status, created_by, started_at, completed_at, prompt_version, model_ref,
    input_hash, output_hash, input_snapshot, confidence, errors, warnings, notes
  ) values (
    v_id, run->>'run_type', run->>'status', run->>'created_by',
    (run->>'started_at')::timestamptz, (run->>'completed_at')::timestamptz,
    run->'prompt_version', run->'model_ref', run->>'input_hash', run->>'output_hash', run->'input_snapshot',
    (run->>'confidence')::double precision,
    jsonb_to_text_array(run->'errors'), jsonb_to_text_array(run->'warnings'), run->>'notes'
  )
  on conflict (id) do update set
    run_type = excluded.run_type,
    status = excluded.status,
    created_by = excluded.created_by,
    started_at = excluded.started_at,
    completed_at = excluded.completed_at,
    prompt_version = excluded.prompt_version,
    model_ref = excluded.model_ref,
    input_hash = excluded.input_hash,
    output_hash = excluded.output_hash,
    input_snapshot = excluded.input_snapshot,
    confidence = excluded.confidence,
    errors = excluded.errors,
    warnings = excluded.warnings,
    notes = excluded.notes;
  perform _replace_provenance_children(v_id, steps, run_outputs, source_ids, evidence_ids);
end;
$$;

-- Server-only: trekk EXECUTE fra PUBLIC, gi eksplisitt til service_role.
revoke execute on function jsonb_to_text_array(jsonb) from public;
revoke execute on function _replace_provenance_children(uuid, jsonb, jsonb, uuid[], uuid[]) from public;
revoke execute on function insert_provenance_run(jsonb, jsonb, jsonb, uuid[], uuid[]) from public;
revoke execute on function upsert_provenance_run(jsonb, jsonb, jsonb, uuid[], uuid[]) from public;
grant execute on function jsonb_to_text_array(jsonb) to service_role;
grant execute on function _replace_provenance_children(uuid, jsonb, jsonb, uuid[], uuid[]) to service_role;
grant execute on function insert_provenance_run(jsonb, jsonb, jsonb, uuid[], uuid[]) to service_role;
grant execute on function upsert_provenance_run(jsonb, jsonb, jsonb, uuid[], uuid[]) to service_role;
