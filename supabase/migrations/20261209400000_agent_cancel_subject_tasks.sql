-- Avbryt aktive agentoppgaver for én gjenstand (ADR 0177). Brukes når en redaktør fjerner en
-- agentfylling: en kontrolloppgave som fortsatt venter, gjelder da en fylling som ikke finnes lenger.
-- Uten avbrudd ville en ny fylling gjenbrukt den gamle kontrolloppgaven (dedup-indeksen) med gammel
-- payload, så den nye fyllingen ikke ble kontrollert. Idempotent; logger hvert avbrudd.
create or replace function agent_cancel_subject_tasks(
  p_kind text, p_subject_type text, p_subject_id text, p_subject_detail text, p_reason text
) returns integer
language plpgsql as $$
declare
  v_task agent_tasks;
  v_count integer := 0;
begin
  for v_task in
    update agent_tasks
    set status = 'cancelled',
        claim_token = null,
        claimed_by = null,
        lease_expires_at = null,
        last_note = left(coalesce(p_reason, 'Avbrutt.'), 2000),
        updated_at = now(),
        completed_at = now()
    where kind = p_kind
      and subject_type = p_subject_type
      and subject_id = p_subject_id
      and subject_detail = coalesce(p_subject_detail, '')
      and status in ('pending', 'claimed', 'blocked')
    returning *
  loop
    v_count := v_count + 1;
    perform agent_log_event(null, v_task.id, 'cancel', 'ok',
      jsonb_build_object('reason', coalesce(p_reason, '')));
  end loop;
  return v_count;
end $$;

do $$
declare
  fn constant text := 'agent_cancel_subject_tasks(text, text, text, text, text)';
begin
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
end $$;
