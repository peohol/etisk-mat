-- Avklaringskøen, del 2 (ADR 0177 pkt. 4, ADR 0181): spørsmål til repo-eier som blir gjenbrukbare regler.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml).
--
-- Et spørsmål som krever repo-eiers faglige/normative vurdering registreres med problemstilling, hva som
-- er prøvd, anbefaling, 2–4 svarvalg og et avgrenset virkeområde (ingredienser, kategorier, dimensjoner,
-- oppgavetyper). Blokkerte oppgaver som venter på svaret knyttes til spørsmålet. Når svaret registreres,
-- blir spørsmålet en gjeldende regel, og de tilknyttede blokkerte oppgavene settes i gang igjen med
-- svaret i `payload.clarifications` (samme vei som `agent_answer_blocked_task`).
--
-- Additivt: én ny tabell og nye funksjoner. `agent_answer_blocked_task` defineres på nytt med samme
-- oppførsel, men deler nå hjelpefunksjonen som setter en blokkert oppgave i gang med et svar.
-- RLS på uten policyer (server-only via service_role), som øvrige agenttabeller.

create table if not exists agent_clarifications (
  id                  uuid primary key default gen_random_uuid(),
  status              text not null default 'open'
    check (status in ('open', 'decided', 'withdrawn', 'retired')),
  title               text not null check (length(btrim(title)) between 5 and 200),
  question            text not null check (length(btrim(question)) between 10 and 2000),
  background          text not null default '' check (length(background) <= 4000),
  recommendation      text not null default '' check (length(recommendation) <= 2000),
  options             jsonb not null check (
    jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 4
  ),
  recommended_option  integer check (recommended_option between 0 and 3),
  -- Minst ett avgrensende felt (Zod-skjemaet i domenet sjekker innholdet).
  scope               jsonb not null check (jsonb_typeof(scope) = 'object' and scope <> '{}'::jsonb),
  task_ids            uuid[] not null default '{}',
  raised_by           text not null check (length(raised_by) between 1 and 120),
  raised_by_key       uuid references agent_keys (id),
  raised_at           timestamptz not null default now(),
  answer              text check (answer is null or length(btrim(answer)) between 1 and 2000),
  chosen_option       integer check (chosen_option between 0 and 3),
  decided_by          text check (decided_by is null or length(decided_by) between 1 and 200),
  decided_by_key      uuid references agent_keys (id),
  decided_at          timestamptz,
  closed_note         text check (closed_note is null or length(closed_note) <= 2000),
  closed_at           timestamptz,
  updated_at          timestamptz not null default now(),
  -- Et avgjort spørsmål (også en senere avviklet regel) har alltid svar, hvem og når; et åpent har ingen.
  constraint agent_clarifications_decision_consistency check (
    (status in ('decided', 'retired'))
      = (answer is not null and decided_by is not null and decided_at is not null)
  ),
  constraint agent_clarifications_recommended_in_range check (
    recommended_option is null or recommended_option < jsonb_array_length(options)
  ),
  constraint agent_clarifications_chosen_in_range check (
    chosen_option is null or chosen_option < jsonb_array_length(options)
  )
);
alter table agent_clarifications enable row level security;

-- Samme spørsmål stilles bare én gang mens det er åpent; nye oppgaver med samme årsak knyttes til det.
create unique index if not exists agent_clarifications_open_title_uq
  on agent_clarifications (lower(btrim(title))) where status = 'open';
create index if not exists agent_clarifications_status_idx
  on agent_clarifications (status, updated_at desc);

-- Hjelper: setter en blokkert oppgave i gang igjen med et svar (låst av kalleren). Svaret legges til i
-- `payload.clarifications` (historikken beholdes), forsøkene nullstilles og oppgaven blir ledig.
create or replace function agent_unblock_task_with_answer(
  p_task_id uuid, p_answer text, p_answered_by text, p_clarification_id uuid
) returns agent_tasks
language plpgsql as $$
declare
  v_task agent_tasks;
begin
  update agent_tasks set
    status = 'pending',
    payload = payload || jsonb_build_object(
      'clarifications',
      coalesce(case when jsonb_typeof(payload -> 'clarifications') = 'array'
                    then payload -> 'clarifications' end, '[]'::jsonb)
        || jsonb_build_array(jsonb_build_object(
          'answer', p_answer,
          'answeredBy', p_answered_by,
          'answeredAt', now(),
          'blockedReason', blocked_reason,
          'blockedNote', last_note,
          'attemptsBefore', attempts
        ) || case when p_clarification_id is null then '{}'::jsonb
                  else jsonb_build_object('clarificationId', p_clarification_id) end)
    ),
    blocked_reason = null,
    attempts = 0,
    last_note = left('Avklart: ' || p_answer, 2000),
    updated_at = now()
  where id = p_task_id and status = 'blocked'
  returning * into v_task;
  return v_task;
end $$;

-- Samme oppførsel som i 20261209600000, nå via hjelperen.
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
  v_task := agent_unblock_task_with_answer(p_task_id, v_answer, v_label, null);

  perform agent_log_event(p_key_id, p_task_id, 'answer', 'ok', '{}'::jsonb);
  return jsonb_build_object('ok', true, 'task', to_jsonb(v_task));
end $$;

-- Still et spørsmål (koordinator eller kontroll). Finnes et åpent spørsmål med samme tittel, knyttes de
-- nye oppgavene til det i stedet (samme prinsipielle årsak samles).
create or replace function agent_raise_clarification(
  p_key_id uuid, p_title text, p_question text, p_background text, p_recommendation text,
  p_options jsonb, p_recommended_option integer, p_scope jsonb, p_task_ids uuid[]
) returns jsonb
language plpgsql as $$
declare
  v_role text := agent_key_role(p_key_id);
  v_label text;
  v_tasks uuid[] := coalesce((select array_agg(distinct t) from unnest(p_task_ids) t), '{}');
  v_row agent_clarifications;
begin
  if v_role is null or v_role not in ('koordinator', 'kontroll') then
    perform agent_log_event(p_key_id, null, 'raise_clarification', 'rejected', jsonb_build_object('code', 'forbidden'));
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if (select count(*) from agent_tasks where id = any(v_tasks)) <> cardinality(v_tasks) then
    perform agent_log_event(p_key_id, null, 'raise_clarification', 'rejected', jsonb_build_object('code', 'unknown_task'));
    return jsonb_build_object('ok', false, 'code', 'unknown_task');
  end if;

  select label into v_label from agent_keys where id = p_key_id;
  insert into agent_clarifications (
    title, question, background, recommendation, options, recommended_option, scope, task_ids,
    raised_by, raised_by_key
  )
  values (btrim(p_title), btrim(p_question), coalesce(p_background, ''), coalesce(p_recommendation, ''),
          p_options, p_recommended_option, p_scope, v_tasks, v_label, p_key_id)
  on conflict ((lower(btrim(title)))) where status = 'open' do nothing
  returning * into v_row;

  if v_row.id is not null then
    perform agent_log_event(p_key_id, null, 'raise_clarification', 'ok',
      jsonb_build_object('clarification_id', v_row.id, 'created', true));
    return jsonb_build_object('ok', true, 'created', true, 'clarification', to_jsonb(v_row));
  end if;

  update agent_clarifications set
    task_ids = (select coalesce(array_agg(distinct t), '{}') from unnest(task_ids || v_tasks) t),
    updated_at = now()
  where lower(btrim(title)) = lower(btrim(p_title)) and status = 'open'
  returning * into v_row;
  perform agent_log_event(p_key_id, null, 'raise_clarification', 'ok',
    jsonb_build_object('clarification_id', v_row.id, 'created', false));
  return jsonb_build_object('ok', true, 'created', false, 'clarification', to_jsonb(v_row));
end $$;

-- Registrer repo-eiers svar. Med nøkkel: bare koordinatoren. Uten nøkkel (null): appen på vegne av en
-- innlogget administrator (server-side, admin sjekket før kallet). Spørsmålet blir en gjeldende regel, og
-- tilknyttede oppgaver som fortsatt er blokkert, settes i gang igjen med svaret.
create or replace function agent_decide_clarification(
  p_key_id uuid, p_clarification_id uuid, p_answer text, p_chosen_option integer,
  p_decided_by text, p_scope jsonb
) returns jsonb
language plpgsql as $$
declare
  v_answer text := btrim(coalesce(p_answer, ''));
  v_by text := btrim(coalesce(p_decided_by, ''));
  v_row agent_clarifications;
  v_task uuid;
  v_unblocked uuid[] := '{}';
begin
  if p_key_id is not null and agent_key_role(p_key_id) is distinct from 'koordinator' then
    perform agent_log_event(p_key_id, null, 'decide_clarification', 'rejected', jsonb_build_object('code', 'forbidden'));
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if length(v_answer) = 0 or length(v_answer) > 2000 or length(v_by) = 0 or length(v_by) > 200 then
    perform agent_log_event(p_key_id, null, 'decide_clarification', 'rejected', jsonb_build_object('code', 'invalid_answer'));
    return jsonb_build_object('ok', false, 'code', 'invalid_answer');
  end if;

  select * into v_row from agent_clarifications where id = p_clarification_id for update;
  if v_row.id is null then
    perform agent_log_event(p_key_id, null, 'decide_clarification', 'rejected',
      jsonb_build_object('code', 'not_found', 'clarification_id', p_clarification_id));
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_row.status <> 'open' then
    perform agent_log_event(p_key_id, null, 'decide_clarification', 'rejected',
      jsonb_build_object('code', 'not_open', 'clarification_id', v_row.id, 'status', v_row.status));
    return jsonb_build_object('ok', false, 'code', 'not_open');
  end if;
  if p_chosen_option is not null
     and (p_chosen_option < 0 or p_chosen_option >= jsonb_array_length(v_row.options)) then
    perform agent_log_event(p_key_id, null, 'decide_clarification', 'rejected',
      jsonb_build_object('code', 'invalid_option', 'clarification_id', v_row.id));
    return jsonb_build_object('ok', false, 'code', 'invalid_option');
  end if;

  update agent_clarifications set
    status = 'decided',
    answer = v_answer,
    chosen_option = p_chosen_option,
    decided_by = v_by,
    decided_by_key = p_key_id,
    decided_at = now(),
    scope = coalesce(p_scope, scope),
    updated_at = now()
  where id = v_row.id
  returning * into v_row;

  -- Lås i fast rekkefølge, og bare oppgaver som fortsatt venter (andre kan være besvart eller avbrutt).
  for v_task in
    select id from agent_tasks
    where id = any(v_row.task_ids) and status = 'blocked'
    order by id
    for update
  loop
    perform agent_unblock_task_with_answer(v_task, v_answer, v_by, v_row.id);
    perform agent_log_event(p_key_id, v_task, 'answer', 'ok', jsonb_build_object('clarification_id', v_row.id));
    v_unblocked := v_unblocked || v_task;
  end loop;

  perform agent_log_event(p_key_id, null, 'decide_clarification', 'ok',
    jsonb_build_object('clarification_id', v_row.id, 'unblocked', cardinality(v_unblocked)));
  return jsonb_build_object('ok', true, 'clarification', to_jsonb(v_row),
                            'unblocked_task_ids', to_jsonb(v_unblocked));
end $$;

-- Trekk et åpent spørsmål (withdrawn) eller avvikle en gjeldende regel (retired). Bare koordinatoren.
-- Tilknyttede oppgaver røres ikke; de kan besvares hver for seg.
create or replace function agent_close_clarification(
  p_key_id uuid, p_clarification_id uuid, p_note text
) returns jsonb
language plpgsql as $$
declare
  v_note text := btrim(coalesce(p_note, ''));
  v_row agent_clarifications;
begin
  if agent_key_role(p_key_id) is distinct from 'koordinator' then
    perform agent_log_event(p_key_id, null, 'close_clarification', 'rejected', jsonb_build_object('code', 'forbidden'));
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  if length(v_note) < 5 or length(v_note) > 2000 then
    perform agent_log_event(p_key_id, null, 'close_clarification', 'rejected', jsonb_build_object('code', 'invalid_answer'));
    return jsonb_build_object('ok', false, 'code', 'invalid_answer');
  end if;

  update agent_clarifications set
    status = case status when 'open' then 'withdrawn' else 'retired' end,
    closed_note = v_note,
    closed_at = now(),
    updated_at = now()
  where id = p_clarification_id and status in ('open', 'decided')
  returning * into v_row;

  if v_row.id is null then
    perform agent_log_event(p_key_id, null, 'close_clarification', 'rejected',
      jsonb_build_object('code', 'not_open', 'clarification_id', p_clarification_id));
    return jsonb_build_object('ok', false,
      'code', case when exists (select 1 from agent_clarifications where id = p_clarification_id)
                   then 'not_open' else 'not_found' end);
  end if;
  perform agent_log_event(p_key_id, null, 'close_clarification', 'ok',
    jsonb_build_object('clarification_id', v_row.id, 'status', v_row.status));
  return jsonb_build_object('ok', true, 'clarification', to_jsonb(v_row));
end $$;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'agent_unblock_task_with_answer(uuid, text, text, uuid)',
    'agent_answer_blocked_task(uuid, uuid, text)',
    'agent_raise_clarification(uuid, text, text, text, text, jsonb, integer, jsonb, uuid[])',
    'agent_decide_clarification(uuid, uuid, text, integer, text, jsonb)',
    'agent_close_clarification(uuid, uuid, text)'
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
