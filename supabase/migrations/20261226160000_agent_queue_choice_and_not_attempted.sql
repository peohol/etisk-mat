-- Agentkøen: velg type oppgave ved uttak, og legg tilbake uten å bruke et forsøk (#684, ADR 0177).
--
-- 1. `agent_claim_task` får `p_subject_details`, som avgrenser uttaket til f.eks. prishull. Uten den
--    virker uttaket som før, så koden som kjører, kan kalle den med de tre gamle parameterne.
--    Oppgaver med lik prioritet tas etter når de sist ble rørt, så en tilbakelagt oppgave går bakerst i
--    stedet for å bli delt ut igjen med en gang.
-- 2. `agent_release_task` får grunnen `not_attempted`: oppgaven er ikke prøvd, eller kan ikke prøves ennå.
--    Uttaket teller da ikke mot maks forsøk. De andre grunnene teller som før.
-- 3. Fem prisoppgaver ble tatt ut og lagt tilbake uten å være prøvd før grunnen fantes. De får forsøket
--    tilbake.
--
-- Ingen nye fullmakter: rollene og hvilke oppgaver de kan ta ut, er uendret.

-- En ny parameter gir en ny funksjon i Postgres. Den gamle må bort, ellers er kall uten den tvetydige.
drop function if exists agent_claim_task(uuid, text[], integer);

create or replace function agent_claim_task(
  p_key_id uuid, p_kinds text[], p_lease_seconds integer, p_subject_details text[] default null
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
    and (p_subject_details is null or subject_detail = any (p_subject_details))
    -- Kontrollører tar bare kontrolloppgaver; andre roller tar aldri kontrolloppgaver.
    and ((v_role = 'kontroll') = (kind = 'quality_check'))
  order by priority desc, updated_at, created_at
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

create or replace function agent_release_task(
  p_key_id uuid, p_task_id uuid, p_claim_token uuid, p_reason text, p_note text
) returns jsonb
language plpgsql as $$
declare
  v_task agent_tasks;
  v_code text;
  v_next text;
begin
  if p_reason is null
     or p_reason not in ('blocked', 'could_not_complete', 'out_of_time', 'not_attempted') then
    perform agent_log_event(p_key_id, p_task_id, 'release', 'rejected', jsonb_build_object('code', 'invalid_reason'));
    return jsonb_build_object('ok', false, 'code', 'invalid_reason');
  end if;
  select * into v_task from agent_tasks where id = p_task_id for update;
  v_code := agent_check_claim(v_task, p_key_id, p_claim_token);
  if v_code is not null then
    perform agent_log_event(p_key_id, p_task_id, 'release', 'rejected', jsonb_build_object('code', v_code));
    return jsonb_build_object('ok', false, 'code', v_code);
  end if;

  -- Brukt opp forsøkene → blokkert uansett grunn, så oppgaven aldri blir liggende som «ledig» uten å
  -- kunne tas ut. Unntaket er `not_attempted`, som gir forsøket tilbake.
  v_next := case
    when p_reason = 'blocked' then 'blocked'
    when p_reason = 'not_attempted' then 'pending'
    when v_task.attempts >= v_task.max_attempts then 'blocked'
    else 'pending'
  end;

  update agent_tasks set
    status = v_next,
    attempts = case when p_reason = 'not_attempted' then greatest(attempts - 1, 0) else attempts end,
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

revoke execute on function agent_claim_task(uuid, text[], integer, text[]) from public, anon, authenticated;
grant execute on function agent_claim_task(uuid, text[], integer, text[]) to service_role;
revoke execute on function agent_release_task(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function agent_release_task(uuid, uuid, uuid, text, text) to service_role;

-- Bare de fem oppgavene, og bare så lenge de står slik de ble lagt tilbake (ett uttak, aldri prøvd).
with restored as (
  update agent_tasks set attempts = 0
  where id in (
      'b8c6cf17-89b1-4360-82a3-3e2240b43c23', -- dijonsennep
      '38d90c5e-b6bb-4c3f-9f25-599b277f08fc', -- honning
      'a7562182-b7a3-4a01-9945-77b9a8d2769f', -- kanel
      'bee62692-b519-45ed-ad2b-aa406fb2f52c', -- pekannøtter
      '5277feba-9d87-4e7c-968d-f79d53971525'  -- søtpotet
    )
    and status = 'pending' and attempts = 1 and last_note like 'Ikke prøvd.%'
  returning id
)
insert into agent_task_events (task_id, key_id, action, outcome, detail)
select id, null, 'restore_attempt', 'ok', jsonb_build_object('reason', 'not_attempted', 'issue', 684)
from restored;
