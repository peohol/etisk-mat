-- Blokkerte agentoppgaver: opprett direkte som blokkert, og en vei tilbake (ADR 0177, avklaringskø del 1).
--
-- 1. `agent_enqueue_blocked_task`: kontrolløren underkjenner en fylling og vil at hullet IKKE fylles på
--    nytt av en agent før noen har avklart det. Oppgaven opprettes da direkte som `blocked` med
--    kontrollørens begrunnelse, i stedet for som ledig. Finnes det allerede en ledig oppgave på samme
--    gjenstand, blokkeres den (samme grunn). En reservert eller allerede blokkert oppgave røres ikke.
-- 2. `agent_answer_blocked_task`: koordinatoren svarer på en blokkert oppgave. Svaret legges i
--    `payload.clarifications` (historikken beholdes), forsøkene nullstilles og oppgaven blir ledig igjen.
--    Bare nøkler med rollen `koordinator`.
--
-- Additivt: nye funksjoner, ingen endring av eksisterende data. Alle overganger logges i samme transaksjon.

create or replace function agent_enqueue_blocked_task(
  p_kind text, p_subject_type text, p_subject_id text, p_subject_detail text,
  p_payload jsonb, p_priority integer, p_created_by text, p_blocked_reason text, p_note text
) returns jsonb
language plpgsql as $$
declare
  v_task agent_tasks;
  v_detail text := coalesce(p_subject_detail, '');
  v_reason text := coalesce(nullif(p_blocked_reason, ''), 'needs_clarification');
  v_note text := left(coalesce(p_note, ''), 2000);
begin
  insert into agent_tasks (
    kind, subject_type, subject_id, subject_detail, payload, priority, created_by,
    status, blocked_reason, last_note
  )
  values (p_kind, p_subject_type, p_subject_id, v_detail, coalesce(p_payload, '{}'::jsonb),
          coalesce(p_priority, 0), coalesce(p_created_by, 'system'), 'blocked', v_reason, v_note)
  on conflict (kind, subject_type, subject_id, subject_detail)
    where status in ('pending', 'claimed', 'blocked')
    do nothing
  returning * into v_task;

  if v_task.id is not null then
    perform agent_log_event(null, v_task.id, 'enqueue', 'ok',
      jsonb_build_object('created_by', v_task.created_by, 'status', 'blocked', 'reason', v_reason));
    return jsonb_build_object('ok', true, 'created', true, 'task', to_jsonb(v_task));
  end if;

  select * into v_task from agent_tasks
  where kind = p_kind and subject_type = p_subject_type and subject_id = p_subject_id
    and subject_detail = v_detail and status in ('pending', 'claimed', 'blocked')
  for update;

  -- En ledig oppgave ville latt en agent fylle hullet på nytt: blokker den med samme grunn.
  if v_task.status = 'pending' then
    update agent_tasks set
      status = 'blocked',
      blocked_reason = v_reason,
      last_note = v_note,
      payload = payload || coalesce(p_payload, '{}'::jsonb),
      updated_at = now()
    where id = v_task.id
    returning * into v_task;
    perform agent_log_event(null, v_task.id, 'block', 'ok', jsonb_build_object('reason', v_reason));
  end if;
  return jsonb_build_object('ok', true, 'created', false, 'task', to_jsonb(v_task));
end $$;

create or replace function agent_answer_blocked_task(
  p_key_id uuid, p_task_id uuid, p_answer text
) returns jsonb
language plpgsql as $$
declare
  v_role text := agent_key_role(p_key_id);
  v_label text;
  v_task agent_tasks;
  v_answer text := btrim(coalesce(p_answer, ''));
begin
  if v_role is distinct from 'koordinator' then
    perform agent_log_event(p_key_id, p_task_id, 'answer', 'rejected', jsonb_build_object('code', 'forbidden'));
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if length(v_answer) = 0 or length(v_answer) > 2000 then
    perform agent_log_event(p_key_id, p_task_id, 'answer', 'rejected', jsonb_build_object('code', 'invalid_answer'));
    return jsonb_build_object('ok', false, 'code', 'invalid_answer');
  end if;

  select * into v_task from agent_tasks where id = p_task_id for update;
  if v_task.id is null then
    perform agent_log_event(p_key_id, p_task_id, 'answer', 'rejected', jsonb_build_object('code', 'not_found'));
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_task.status <> 'blocked' then
    perform agent_log_event(p_key_id, p_task_id, 'answer', 'rejected',
      jsonb_build_object('code', 'not_blocked', 'status', v_task.status));
    return jsonb_build_object('ok', false, 'code', 'not_blocked');
  end if;

  select label into v_label from agent_keys where id = p_key_id;

  update agent_tasks set
    status = 'pending',
    payload = payload || jsonb_build_object(
      'clarifications',
      coalesce(case when jsonb_typeof(payload -> 'clarifications') = 'array'
                    then payload -> 'clarifications' end, '[]'::jsonb)
        || jsonb_build_array(jsonb_build_object(
          'answer', v_answer,
          'answeredBy', v_label,
          'answeredAt', now(),
          'blockedReason', v_task.blocked_reason,
          'blockedNote', v_task.last_note,
          'attemptsBefore', v_task.attempts
        ))
    ),
    blocked_reason = null,
    attempts = 0,
    last_note = left('Avklart: ' || v_answer, 2000),
    updated_at = now()
  where id = p_task_id
  returning * into v_task;

  perform agent_log_event(p_key_id, p_task_id, 'answer', 'ok', '{}'::jsonb);
  return jsonb_build_object('ok', true, 'task', to_jsonb(v_task));
end $$;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'agent_enqueue_blocked_task(text, text, text, text, jsonb, integer, text, text, text)',
    'agent_answer_blocked_task(uuid, uuid, text)'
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
