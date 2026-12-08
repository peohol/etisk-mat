-- Agentkø med leie, agentnøkler og append-only hendelseslogg (ADR 0177, steg 2).
--
-- Mønsteret er hentet fra Antidep: oppgaver tas ut i databasen med `FOR UPDATE SKIP LOCKED`, et
-- uttak gir en tidsbegrenset leie og et nytt håndtak (`claim_token`) hver gang, og alle
-- tilstandsoverganger skjer i databasefunksjoner som også skriver en hendelse i samme transaksjon.
-- Avvisninger returneres som tilstand (`ok: false` + `code`), ikke som unntak, så hendelsessporet
-- ikke rulles tilbake.
--
-- Rollen følger nøkkelen (`agent_keys.role`) og er aldri en parameter fra agenten. Nøkkelen lagres
-- bare som SHA-256 (hex). Utstedelse av nøkler er en ny fullmakt og gjøres ikke av denne migrasjonen.
--
-- Additivt og reversibelt: nye tabeller/funksjoner, ingen endring av eksisterende data.
-- RLS er aktivert UTEN policyer (server-only via service_role), som øvrige admin-tabeller.

create table if not exists agent_keys (
  id uuid primary key default gen_random_uuid(),
  label text not null check (length(label) between 1 and 120),
  role text not null check (role in ('les', 'kunnskap', 'kontroll', 'koordinator')),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
alter table agent_keys enable row level security;

create table if not exists agent_tasks (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (
    kind in ('fill_gap', 'review_ingredient', 'resolve_recipe_issue', 'import_recipe', 'quality_check')
  ),
  subject_type text not null check (subject_type in ('ingredient', 'recipe', 'submission', 'candidate')),
  subject_id text not null check (length(subject_id) between 1 and 200),
  -- Skiller flere oppgaver av samme type på samme gjenstand (f.eks. dimensjonen ved fill_gap).
  subject_detail text not null default '' check (length(subject_detail) <= 200),
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'claimed', 'blocked', 'done', 'cancelled')),
  priority integer not null default 0,
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 3 check (max_attempts between 1 and 20),
  claim_token uuid,
  claimed_by uuid references agent_keys (id),
  lease_expires_at timestamptz,
  blocked_reason text,
  result jsonb,
  last_note text,
  created_by text not null default 'system',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  -- En reservert oppgave har alltid håndtak, eier og leie; ingen andre statuser har det.
  constraint agent_tasks_claim_consistency check (
    (status = 'claimed') = (claim_token is not null and claimed_by is not null and lease_expires_at is not null)
  )
);
alter table agent_tasks enable row level security;

-- Én aktiv oppgave per gjenstand og type: to tråder kan aldri jobbe med det samme samtidig, og
-- gjentatt opprettelse er idempotent.
create unique index if not exists agent_tasks_active_subject_uq
  on agent_tasks (kind, subject_type, subject_id, subject_detail)
  where status in ('pending', 'claimed', 'blocked');
create index if not exists agent_tasks_queue_idx on agent_tasks (status, kind, priority desc, created_at);

create table if not exists agent_task_events (
  id bigint generated always as identity primary key,
  task_id uuid references agent_tasks (id),
  key_id uuid references agent_keys (id),
  action text not null check (length(action) between 1 and 80),
  outcome text not null check (outcome in ('ok', 'rejected', 'error')),
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table agent_task_events enable row level security;
create index if not exists agent_task_events_task_idx on agent_task_events (task_id, created_at);

-- Append-only: hendelser kan aldri endres eller slettes.
create or replace function agent_task_events_append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'agent_task_events er append-only';
end $$;
drop trigger if exists agent_task_events_no_update on agent_task_events;
create trigger agent_task_events_no_update before update or delete on agent_task_events
  for each row execute function agent_task_events_append_only();

-- Hjelper: aktiv nøkkel → rolle (null hvis ukjent/tilbaketrukket).
create or replace function agent_key_role(p_key_id uuid) returns text
language sql stable as $$
  select role from agent_keys where id = p_key_id and revoked_at is null
$$;

-- Logg et kall (lese-handlinger, avvisninger, køhendelser). Peker kallet på en oppgave som
-- ikke finnes (f.eks. not_found), lagres id-en i detail i stedet for som fremmednøkkel, slik
-- at loggingen aldri feiler og gjør en avvisning om til en 500-feil.
create or replace function agent_log_event(
  p_key_id uuid, p_task_id uuid, p_action text, p_outcome text, p_detail jsonb
) returns void
language sql as $$
  with known as (
    select exists (select 1 from agent_tasks where id = p_task_id) as found
  )
  insert into agent_task_events (task_id, key_id, action, outcome, detail)
  select
    case when known.found then p_task_id end,
    p_key_id, p_action, p_outcome,
    case
      when p_task_id is not null and not known.found
        then coalesce(p_detail, '{}'::jsonb) || jsonb_build_object('task_id', p_task_id)
      else coalesce(p_detail, '{}'::jsonb)
    end
  from known
$$;

-- Opprett oppgave (idempotent): finnes en aktiv oppgave på samme gjenstand, returneres den.
create or replace function agent_enqueue_task(
  p_kind text, p_subject_type text, p_subject_id text, p_subject_detail text,
  p_payload jsonb, p_priority integer, p_created_by text
) returns jsonb
language plpgsql as $$
declare
  v_task agent_tasks;
begin
  insert into agent_tasks (kind, subject_type, subject_id, subject_detail, payload, priority, created_by)
  values (p_kind, p_subject_type, p_subject_id, coalesce(p_subject_detail, ''),
          coalesce(p_payload, '{}'::jsonb), coalesce(p_priority, 0), coalesce(p_created_by, 'system'))
  on conflict (kind, subject_type, subject_id, subject_detail)
    where status in ('pending', 'claimed', 'blocked')
    do nothing
  returning * into v_task;

  if v_task.id is null then
    select * into v_task from agent_tasks
    where kind = p_kind and subject_type = p_subject_type and subject_id = p_subject_id
      and subject_detail = coalesce(p_subject_detail, '')
      and status in ('pending', 'claimed', 'blocked');
    return jsonb_build_object('ok', true, 'created', false, 'task', to_jsonb(v_task));
  end if;

  perform agent_log_event(null, v_task.id, 'enqueue', 'ok',
    jsonb_build_object('created_by', v_task.created_by));
  return jsonb_build_object('ok', true, 'created', true, 'task', to_jsonb(v_task));
end $$;

-- Ta ut neste ledige oppgave med leie. Utløpte leier regnes som ledige.
create or replace function agent_claim_task(
  p_key_id uuid, p_kinds text[], p_lease_seconds integer
) returns jsonb
language plpgsql as $$
declare
  v_role text := agent_key_role(p_key_id);
  v_lease integer := least(greatest(coalesce(p_lease_seconds, 900), 60), 7200);
  v_task agent_tasks;
begin
  if v_role is null or v_role = 'les' then
    perform agent_log_event(p_key_id, null, 'claim', 'rejected', jsonb_build_object('code', 'forbidden'));
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  -- Utløpte uttak som har brukt opp forsøkene, blokkeres (ellers ville en oppgave som krasjer uten
  -- frigivelse bli tatt ut på nytt i det uendelige).
  with exhausted as (
    update agent_tasks set
      status = 'blocked',
      claim_token = null, claimed_by = null, lease_expires_at = null,
      blocked_reason = 'max_attempts',
      last_note = coalesce(last_note, 'Leien gikk ut uten levering.'),
      updated_at = now()
    where status = 'claimed' and lease_expires_at < now() and attempts >= max_attempts
    returning id
  )
  insert into agent_task_events (task_id, key_id, action, outcome, detail)
  select id, null, 'expire', 'ok', jsonb_build_object('status', 'blocked', 'reason', 'max_attempts')
  from exhausted;

  select * into v_task from agent_tasks
  where (status = 'pending' or (status = 'claimed' and lease_expires_at < now()))
    and attempts < max_attempts
    and (p_kinds is null or kind = any (p_kinds))
    -- Kontrollører tar bare kontrolloppgaver; andre roller tar aldri kontrolloppgaver.
    and ((v_role = 'kontroll') = (kind = 'quality_check'))
  order by priority desc, created_at
  limit 1
  for update skip locked;

  if v_task.id is null then
    return jsonb_build_object('ok', true, 'claimed', false, 'reason', 'no_work');
  end if;

  update agent_tasks set
    status = 'claimed',
    claim_token = gen_random_uuid(),
    claimed_by = p_key_id,
    lease_expires_at = now() + make_interval(secs => v_lease),
    attempts = attempts + 1,
    updated_at = now()
  where id = v_task.id
  returning * into v_task;

  perform agent_log_event(p_key_id, v_task.id, 'claim', 'ok',
    jsonb_build_object('attempt', v_task.attempts, 'lease_seconds', v_lease));
  return jsonb_build_object('ok', true, 'claimed', true, 'task', to_jsonb(v_task));
end $$;

-- Felles kontroll av håndtak: returnerer null når uttaket er gyldig, ellers en avvisningskode.
create or replace function agent_check_claim(
  p_task agent_tasks, p_key_id uuid, p_claim_token uuid
) returns text
language sql stable as $$
  select case
    when p_task.id is null then 'not_found'
    when p_task.status <> 'claimed' then 'not_claimed'
    when p_task.claim_token is distinct from p_claim_token then 'stale_claim'
    when p_task.claimed_by is distinct from p_key_id then 'stale_claim'
    when p_task.lease_expires_at < now() then 'lease_expired'
    else null
  end
$$;

create or replace function agent_heartbeat_task(
  p_key_id uuid, p_task_id uuid, p_claim_token uuid, p_lease_seconds integer
) returns jsonb
language plpgsql as $$
declare
  v_task agent_tasks;
  v_code text;
  v_lease integer := least(greatest(coalesce(p_lease_seconds, 900), 60), 7200);
begin
  select * into v_task from agent_tasks where id = p_task_id for update;
  v_code := agent_check_claim(v_task, p_key_id, p_claim_token);
  if v_code is not null then
    perform agent_log_event(p_key_id, p_task_id, 'heartbeat', 'rejected', jsonb_build_object('code', v_code));
    return jsonb_build_object('ok', false, 'code', v_code);
  end if;
  update agent_tasks set lease_expires_at = now() + make_interval(secs => v_lease), updated_at = now()
  where id = p_task_id returning * into v_task;
  perform agent_log_event(p_key_id, p_task_id, 'heartbeat', 'ok',
    jsonb_build_object('lease_seconds', v_lease));
  return jsonb_build_object('ok', true, 'task', to_jsonb(v_task));
end $$;

-- Gi fra seg en oppgave med lukket grunn. `blocked` = venter på avklaring/avhengighet;
-- `could_not_complete` og `out_of_time` legger den tilbake i køen.
-- Hvert uttak teller som et forsøk, så etter siste forsøk blokkeres oppgaven (max_attempts)
-- i stedet for å gå i ring.
create or replace function agent_release_task(
  p_key_id uuid, p_task_id uuid, p_claim_token uuid, p_reason text, p_note text
) returns jsonb
language plpgsql as $$
declare
  v_task agent_tasks;
  v_code text;
  v_next text;
begin
  if p_reason not in ('blocked', 'could_not_complete', 'out_of_time') then
    perform agent_log_event(p_key_id, p_task_id, 'release', 'rejected', jsonb_build_object('code', 'invalid_reason'));
    return jsonb_build_object('ok', false, 'code', 'invalid_reason');
  end if;
  select * into v_task from agent_tasks where id = p_task_id for update;
  v_code := agent_check_claim(v_task, p_key_id, p_claim_token);
  if v_code is not null then
    perform agent_log_event(p_key_id, p_task_id, 'release', 'rejected', jsonb_build_object('code', v_code));
    return jsonb_build_object('ok', false, 'code', v_code);
  end if;

  -- Brukt opp forsøkene → blokkert uansett grunn, så oppgaven aldri blir liggende som
  -- «ledig» uten å kunne tas ut.
  v_next := case
    when p_reason = 'blocked' then 'blocked'
    when v_task.attempts >= v_task.max_attempts then 'blocked'
    else 'pending'
  end;

  update agent_tasks set
    status = v_next,
    claim_token = null, claimed_by = null, lease_expires_at = null,
    blocked_reason = case when v_next = 'blocked'
      then case when p_reason = 'blocked' then 'needs_clarification' else 'max_attempts' end
      else null end,
    last_note = p_note,
    updated_at = now()
  where id = p_task_id returning * into v_task;

  perform agent_log_event(p_key_id, p_task_id, 'release', 'ok',
    jsonb_build_object('reason', p_reason, 'status', v_next));
  return jsonb_build_object('ok', true, 'task', to_jsonb(v_task));
end $$;

-- Fullfør med resultat. Idempotent: samme håndtak to ganger registrerer ingenting nytt.
create or replace function agent_complete_task(
  p_key_id uuid, p_task_id uuid, p_claim_token uuid, p_result jsonb
) returns jsonb
language plpgsql as $$
declare
  v_task agent_tasks;
  v_code text;
begin
  select * into v_task from agent_tasks where id = p_task_id for update;
  if v_task.status = 'done' and (v_task.result ->> '_claim_token') = p_claim_token::text then
    return jsonb_build_object('ok', true, 'already_recorded', true, 'task', to_jsonb(v_task));
  end if;
  v_code := agent_check_claim(v_task, p_key_id, p_claim_token);
  if v_code is not null then
    perform agent_log_event(p_key_id, p_task_id, 'complete', 'rejected', jsonb_build_object('code', v_code));
    return jsonb_build_object('ok', false, 'code', v_code);
  end if;

  update agent_tasks set
    status = 'done',
    result = coalesce(p_result, '{}'::jsonb) || jsonb_build_object('_claim_token', p_claim_token::text),
    claim_token = null, claimed_by = null, lease_expires_at = null,
    completed_at = now(), updated_at = now()
  where id = p_task_id returning * into v_task;

  perform agent_log_event(p_key_id, p_task_id, 'complete', 'ok', '{}'::jsonb);
  return jsonb_build_object('ok', true, 'already_recorded', false, 'task', to_jsonb(v_task));
end $$;

-- Server-only: ingen klientrolle skal kunne kalle funksjonene.
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'agent_task_events_append_only()',
    'agent_key_role(uuid)',
    'agent_log_event(uuid, uuid, text, text, jsonb)',
    'agent_enqueue_task(text, text, text, text, jsonb, integer, text)',
    'agent_claim_task(uuid, text[], integer)',
    'agent_check_claim(agent_tasks, uuid, uuid)',
    'agent_heartbeat_task(uuid, uuid, uuid, integer)',
    'agent_release_task(uuid, uuid, uuid, text, text)',
    'agent_complete_task(uuid, uuid, uuid, jsonb)'
  ] loop
    execute format('revoke execute on function %s from public', fn);
    if to_regrole('anon') is not null then
      execute format('revoke execute on function %s from anon', fn);
    end if;
    if to_regrole('authenticated') is not null then
      execute format('revoke execute on function %s from authenticated', fn);
    end if;
    if to_regrole('service_role') is not null then
      execute format('grant execute on function %s to service_role', fn);
    end if;
  end loop;
end $$;
