-- Brukerens egen KI-agent kan se og endre måltidskalenderen, når brukeren har gitt lov (leveranse 8 i
-- docs/plans/maltidsplanlegging-teknisk.md, ja fra Peder 01.01.2027). Additivt.
--
-- Tillatelsen ligger på tilkoblingen og er av til brukeren slår den på. Den prøves her, i samme transaksjon som
-- endringen, så en agent som er koblet fra eller har mistet tillatelsen, aldri rekker å skrive.

alter table user_agent_connections add column if not exists calendar_access boolean not null default false;
-- Valget på samtykkesiden, til koden veksles inn.
alter table user_agent_tokens add column if not exists calendar_access boolean not null default false;

-- Som før (20261227070000), og tar med valget fra samtykket.
create or replace function user_agent_exchange(
  p_code_hash text, p_client_id text, p_redirect_uri text, p_code_challenge text,
  p_access_hash text, p_refresh_hash text
) returns boolean language plpgsql as $$
declare
  c user_agent_tokens;
  v_connection user_agent_connections;
begin
  perform user_agent_require_enabled();
  select * into c from user_agent_tokens where token_hash = p_code_hash and kind = 'code' for update;
  if not found then return false; end if;
  if c.used_at is not null then
    update user_agent_connections set revoked_at = now() where id = c.connection_id and revoked_at is null;
    return false;
  end if;
  if c.expires_at < now() or c.client_id <> p_client_id or c.redirect_uri <> p_redirect_uri
     or c.code_challenge <> p_code_challenge then
    return false;
  end if;
  -- Én innveksling om gangen per bruker, ellers kan to koder samtidig stoppe på den unike indeksen.
  perform pg_advisory_xact_lock(hashtext('user_agent_exchange'), hashtext(c.user_id::text));
  update user_agent_connections set revoked_at = now()
    where user_id = c.user_id and client_name = c.client_name and revoked_at is null;
  insert into user_agent_connections (user_id, client_id, client_name, scope, calendar_access)
    values (c.user_id, c.client_id, c.client_name, c.scope, c.calendar_access)
    returning * into v_connection;
  update user_agent_tokens set used_at = now(), connection_id = v_connection.id where token_hash = p_code_hash;
  perform user_agent_issue(v_connection, p_access_hash, p_refresh_hash);
  delete from user_agent_tokens where expires_at < now() - interval '1 day';
  return true;
end $$;

-- Hva en agent har endret i kalenderen, så brukeren kan se det og angre. Uten navn på retter og uten fritekst.
-- `before` og `after` er radene endringen berørte, etter id: bare i `after` er lagt inn, bare i `before` er tatt bort.
create table if not exists agent_calendar_changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  agent_name text not null check (length(agent_name) between 1 and 80),
  -- Kalenderen agenten så, og det den ba om. Samme bestilling sendt på nytt gir samme svar, ikke to endringer.
  base_version text not null,
  request jsonb not null,
  before jsonb not null,
  after jsonb not null,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);
create index if not exists agent_calendar_changes_user_idx on agent_calendar_changes (user_id, created_at desc);
alter table agent_calendar_changes enable row level security;

-- Hele kalenderen til én bruker, etter id. Tidssonen er fast, så to økter alltid skriver den likt.
create or replace function planned_dishes_state(p_user uuid) returns jsonb
language sql stable security invoker set search_path = '' set timezone = 'UTC' as $$
  select coalesce(jsonb_object_agg(d.id, to_jsonb(d) - 'user_id'), '{}')
  from public.planned_dishes d where d.user_id = p_user
$$;

-- Det som er annerledes i `a` enn i `b`.
create or replace function jsonb_entries_changed(a jsonb, b jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(a) where b -> key is distinct from value
$$;

-- Tilkoblingen, når brukeren har gitt den lov til å bruke kalenderen. Låses, så tillatelsen gjelder til endringen er
-- lagret. En bryter som er av, er en feil og ikke et nei.
create or replace function user_agent_calendar_connection(p_connection uuid) returns user_agent_connections
language plpgsql set search_path = '' as $$
declare
  k public.user_agent_connections;
begin
  if not exists (select from public.user_agent_access where enabled)
     or (select count(*) from public.feature_switches
         where name in ('meal_calendar', 'agent_calendar') and enabled) < 2 then
    raise exception 'Kalenderen er slått av for KI-agenter' using errcode = 'feature_not_supported';
  end if;
  select * into k from public.user_agent_connections
    where id = p_connection and revoked_at is null and calendar_access for share;
  if not found then
    raise exception 'Brukeren har ikke gitt lov' using errcode = 'insufficient_privilege';
  end if;
  return k;
end $$;

-- Merket på kalenderen slik den er nå. En endring må vise det, ellers bygger den på en gammel kalender.
create or replace function user_agent_calendar_version(p_connection uuid) returns text
language plpgsql set search_path = '' as $$
declare
  k public.user_agent_connections := public.user_agent_calendar_connection(p_connection);
begin
  return md5(public.planned_dishes_state(k.user_id)::text);
end $$;

-- Utfører endringene samlet: alle eller ingen. Brukeren kommer fra tilkoblingen, aldri fra agenten.
create or replace function user_agent_change_calendar(p_connection uuid, p_version text, p_changes jsonb)
returns jsonb language plpgsql set search_path = '' as $$
declare
  c_max_per_day constant integer := 50;
  k public.user_agent_connections := public.user_agent_calendar_connection(p_connection);
  saved public.agent_calendar_changes;
  state_before jsonb;
  state_after jsonb;
  change jsonb;
  dish public.planned_dishes;
begin
  perform pg_advisory_xact_lock(hashtext('agent_calendar'), hashtext(k.user_id::text));
  perform 1 from public.planned_dishes where user_id = k.user_id for update;
  state_before := public.planned_dishes_state(k.user_id);

  if md5(state_before::text) <> p_version then
    -- Mistet agenten svaret og prøver igjen, er endringen alt gjort.
    select * into saved from public.agent_calendar_changes
      where user_id = k.user_id and agent_name = k.client_name and base_version = p_version
        and request = p_changes and undone_at is null
      order by created_at desc limit 1;
    if not found then
      raise exception 'Kalenderen er endret' using errcode = 'no_data_found';
    end if;
    return jsonb_build_object('id', saved.id, 'before', saved.before, 'after', saved.after, 'repeated', true,
                              'version', md5(state_before::text));
  end if;

  if (select count(*) from public.agent_calendar_changes
      where user_id = k.user_id and created_at > now() - interval '1 day') >= c_max_per_day then
    raise exception 'For mange endringer på ett døgn' using errcode = 'program_limit_exceeded';
  end if;

  for change in select value from jsonb_array_elements(p_changes) loop
    if change ->> 'do' = 'add' then
      insert into public.planned_dishes (user_id, planned_on, meal, recipe_id, servings)
        values (k.user_id, (change ->> 'date')::date, change ->> 'meal', change ->> 'recipeId',
                (change ->> 'servings')::integer);
      continue;
    end if;
    select * into dish from public.planned_dishes
      where user_id = k.user_id and id = (change ->> 'dishId')::uuid;
    if not found then
      raise exception 'Kalenderen er endret' using errcode = 'no_data_found';
    end if;
    case change ->> 'do'
      when 'remove' then
        if dish.locked then
          raise exception 'Retten er låst' using errcode = 'object_not_in_prerequisite_state';
        end if;
        delete from public.planned_dishes where id = dish.id;
      -- Tilbehøret hører til oppskriften, så den nye retten får sitt eget.
      when 'replace' then
        update public.planned_dishes set recipe_id = change ->> 'recipeId', sides = null where id = dish.id;
      when 'move' then
        update public.planned_dishes set planned_on = (change ->> 'date')::date where id = dish.id;
      when 'lock' then
        update public.planned_dishes set locked = (change ->> 'locked')::boolean where id = dish.id;
    end case;
  end loop;

  state_after := public.planned_dishes_state(k.user_id);
  delete from public.agent_calendar_changes where user_id = k.user_id and created_at < now() - interval '30 days';
  insert into public.agent_calendar_changes (user_id, agent_name, base_version, request, before, after)
    values (k.user_id, k.client_name, p_version, p_changes,
            public.jsonb_entries_changed(state_before, state_after),
            public.jsonb_entries_changed(state_after, state_before))
    returning * into saved;
  return jsonb_build_object('id', saved.id, 'before', saved.before, 'after', saved.after, 'repeated', false,
                            'version', md5(state_after::text));
end $$;

-- Legger kalenderen tilbake slik den var før endringen. Er noe av det endringen berørte, endret siden, røres ingenting.
-- `p_agent` er satt når en agent angrer: den når bare sine egne endringer.
create or replace function revert_calendar_change(p_user uuid, p_change uuid, p_agent text) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  saved public.agent_calendar_changes;
  state_now jsonb;
begin
  select * into saved from public.agent_calendar_changes
    where id = p_change and user_id = p_user and (p_agent is null or agent_name = p_agent) for update;
  if not found then
    raise exception 'Fant ikke endringen' using errcode = 'undefined_object';
  end if;
  if saved.undone_at is not null then return; end if;

  perform 1 from public.planned_dishes where user_id = p_user for update;
  state_now := public.planned_dishes_state(p_user);
  if exists (
    select from jsonb_object_keys(saved.before || saved.after) as key
      where state_now -> key is distinct from saved.after -> key
  ) or exists (
    -- Rester brukeren har lagt inn siden, følger retten når den byttes eller fjernes, så de må også stå i fred.
    select from public.planned_dishes
      where user_id = p_user and (saved.before || saved.after) ? leftovers_of::text and not saved.after ? id::text
        and created_at > saved.created_at
  ) then
    raise exception 'Kalenderen er endret' using errcode = 'no_data_found';
  end if;

  delete from public.planned_dishes
    where user_id = p_user and saved.after ? id::text and not saved.before ? id::text;
  -- En rett agenten låste, må låses opp før den kan flyttes tilbake.
  update public.planned_dishes set locked = false
    where user_id = p_user and locked and saved.before -> id::text ->> 'locked' = 'false';
  update public.planned_dishes d
    set planned_on = r.planned_on, recipe_id = r.recipe_id, locked = r.locked, servings = r.servings,
        eating_servings = r.eating_servings, sides = r.sides
    from jsonb_each(saved.before) as b, jsonb_populate_record(null::public.planned_dishes, b.value) as r
    where d.user_id = p_user and d.id = r.id;
  insert into public.planned_dishes
      (id, user_id, planned_on, meal, recipe_id, created_at, locked, servings, eating_servings, leftovers_of, sides)
    select r.id, p_user, r.planned_on, r.meal, r.recipe_id, r.created_at, r.locked, r.servings, r.eating_servings,
           r.leftovers_of, r.sides
    from jsonb_each(saved.before) as b, jsonb_populate_record(null::public.planned_dishes, b.value) as r
    where not saved.after ? b.key;
  update public.agent_calendar_changes set undone_at = now() where id = saved.id;
end $$;

-- Agenten angrer en av sine egne endringer. Svarer med merket på kalenderen etterpå.
create or replace function user_agent_undo_calendar_change(p_connection uuid, p_change uuid) returns text
language plpgsql set search_path = '' as $$
declare
  k public.user_agent_connections := public.user_agent_calendar_connection(p_connection);
begin
  perform public.revert_calendar_change(k.user_id, p_change, k.client_name);
  return md5(public.planned_dishes_state(k.user_id)::text);
end $$;

-- Brukeren angrer selv i appen, uansett om agenten fortsatt har lov.
create or replace function undo_agent_calendar_change(p_change uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform public.revert_calendar_change((select auth.uid()), p_change, null);
end $$;

-- Egen bryter, så det å endre kalenderen kan stoppes uten å stoppe lesingen.
insert into feature_switches (name, enabled) values ('agent_calendar', true) on conflict (name) do nothing;

do $$
declare
  fn text;
  grantee text;
begin
  foreach fn in array array[
    'planned_dishes_state(uuid)',
    'jsonb_entries_changed(jsonb, jsonb)',
    'user_agent_calendar_connection(uuid)',
    'user_agent_calendar_version(uuid)',
    'user_agent_change_calendar(uuid, text, jsonb)',
    'revert_calendar_change(uuid, uuid, text)',
    'user_agent_undo_calendar_change(uuid, uuid)',
    'undo_agent_calendar_change(uuid)'
  ] loop
    execute format('revoke all on function %s from public', fn);
    foreach grantee in array array['anon', 'authenticated'] loop
      if to_regrole(grantee) is not null then
        execute format('revoke all on function %s from %I', fn, grantee);
      end if;
    end loop;
    if to_regrole('service_role') is not null then
      execute format('grant execute on function %s to service_role', fn);
    end if;
  end loop;

  revoke all on agent_calendar_changes from public;
  foreach grantee in array array['anon', 'authenticated'] loop
    if to_regrole(grantee) is not null then
      execute format('revoke all on agent_calendar_changes from %I', grantee);
    end if;
  end loop;
  if to_regrole('service_role') is not null then
    grant select, insert, update, delete on agent_calendar_changes to service_role;
  end if;

  if to_regprocedure('auth.uid()') is null then
    raise notice 'auth.uid() finnes ikke (vanlig Postgres). Hopper over tilgangen for brukerne.';
    return;
  end if;
  drop policy if exists agent_calendar_changes_own on agent_calendar_changes;
  create policy agent_calendar_changes_own on agent_calendar_changes for all to authenticated
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
  grant select, delete on agent_calendar_changes to authenticated;
  grant update (undone_at) on agent_calendar_changes to authenticated;
  -- Disse to kjører med brukerens egne rettigheter, så radsikkerheten stopper alt som ikke er deres.
  grant execute on function planned_dishes_state(uuid) to authenticated;
  grant execute on function revert_calendar_change(uuid, uuid, text) to authenticated;
  grant execute on function undo_agent_calendar_change(uuid) to authenticated;
end $$;
