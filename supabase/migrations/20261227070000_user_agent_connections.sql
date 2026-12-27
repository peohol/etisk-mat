-- Brukerens egen KI-agent (#838, ADR 20261227-hk4j): tilkoblinger med lesetilgang til egne preferanser og
-- beholdning, for måltidsplanlegging.
--
-- Bevisst adskilt fra `agent_keys` og `agent_oauth_tokens` (redaksjonelle agenter, ADR 0177 og #812): et token herfra
-- finnes ikke der, og omvendt, så ingen brukertilgang kan nå redaksjonelle handlinger.
--
-- Additivt. RLS uten policyer: bare service_role når tabellene. `user_id` = auth.users.id uten hard FK, som de andre
-- brukertabellene. Radene slettes sammen med kontoen (`USER_OWNED_TABLES`), og serveren slår i tillegg opp kontoen ved
-- hvert kall.

-- Bryteren for hele piloten. `enabled = false` stopper alle kall, fornyelser og nye tilkoblinger med en gang, uten ny
-- utrulling. Tilkoblingene beholdes, så de virker igjen når den slås på.
create table if not exists user_agent_access (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into user_agent_access (id) values (true) on conflict (id) do nothing;
alter table user_agent_access enable row level security;

create table if not exists user_agent_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  client_id text not null check (length(client_id) between 1 and 500),
  client_name text not null check (length(client_name) between 1 and 80),
  -- Etappe 1 har bare lesing. Skriving blir et eget omfang med eget samtykke.
  scope text not null check (scope in ('meny.les')),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  -- Kall i minuttet `last_used_at` ligger i.
  minute_calls integer not null default 0,
  revoked_at timestamptz
);
alter table user_agent_connections enable row level security;
-- Én aktiv tilkobling per bruker og KI-tjeneste.
create unique index if not exists user_agent_connections_active_uq
  on user_agent_connections (user_id, client_name) where revoked_at is null;

create table if not exists user_agent_tokens (
  -- Bare SHA-256 lagres.
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  kind text not null check (kind in ('code', 'access', 'refresh')),
  user_id uuid not null,
  client_id text not null,
  client_name text not null,
  scope text not null check (scope in ('meny.les')),
  -- En kode får tilkoblingen først når den veksles inn.
  connection_id uuid references user_agent_connections (id) on delete cascade,
  redirect_uri text,
  code_challenge text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  constraint user_agent_tokens_code check (
    (kind = 'code') = (redirect_uri is not null and code_challenge is not null)
  ),
  constraint user_agent_tokens_connection check (kind = 'code' or connection_id is not null)
);
alter table user_agent_tokens enable row level security;
create index if not exists user_agent_tokens_connection_idx on user_agent_tokens (connection_id);
create index if not exists user_agent_tokens_user_idx on user_agent_tokens (user_id);

create or replace function user_agent_enabled() returns boolean language sql stable as $$
  select coalesce((select enabled from user_agent_access), false)
$$;

-- Er piloten slått av, er det en feil, ikke et avslag. Et avslag ville fått KI-tjenesten til å glemme tilkoblingen.
create or replace function user_agent_require_enabled() returns void language plpgsql stable as $$
begin
  if not user_agent_enabled() then raise exception 'Tilgangen for KI-agenter er slått av.'; end if;
end $$;

create or replace function user_agent_issue(
  p_connection user_agent_connections, p_access_hash text, p_refresh_hash text
) returns void language sql as $$
  insert into user_agent_tokens
    (token_hash, kind, user_id, client_id, client_name, scope, connection_id, expires_at)
  values
    (p_access_hash, 'access', p_connection.user_id, p_connection.client_id, p_connection.client_name,
     p_connection.scope, p_connection.id, now() + interval '1 hour'),
    (p_refresh_hash, 'refresh', p_connection.user_id, p_connection.client_id, p_connection.client_name,
     p_connection.scope, p_connection.id, now() + interval '90 days')
$$;

-- Veksler en godkjent kode inn i en tilkobling for brukeren som godkjente. En kode brukt to ganger kan være stjålet,
-- så tilkoblingen den ga, trekkes da tilbake.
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
  insert into user_agent_connections (user_id, client_id, client_name, scope)
    values (c.user_id, c.client_id, c.client_name, c.scope)
    returning * into v_connection;
  update user_agent_tokens set used_at = now(), connection_id = v_connection.id where token_hash = p_code_hash;
  perform user_agent_issue(v_connection, p_access_hash, p_refresh_hash);
  delete from user_agent_tokens where expires_at < now() - interval '1 day';
  return true;
end $$;

-- Fornyer en tilkobling. Fornyelsestokenet byttes hver gang. Gjenbruk innen ett minutt godtas (klienten kan ha mistet
-- svaret); senere gjenbruk kan være tyveri, og da trekkes tilkoblingen tilbake.
create or replace function user_agent_refresh(
  p_refresh_hash text, p_client_id text, p_access_hash text, p_new_refresh_hash text
) returns boolean language plpgsql as $$
declare
  t user_agent_tokens;
  v_connection user_agent_connections;
begin
  perform user_agent_require_enabled();
  select * into t from user_agent_tokens where token_hash = p_refresh_hash and kind = 'refresh' for update;
  if not found or t.expires_at < now() or t.client_id <> p_client_id then return false; end if;
  select * into v_connection from user_agent_connections where id = t.connection_id and revoked_at is null;
  if not found then return false; end if;
  if t.used_at < now() - interval '1 minute' then
    update user_agent_connections set revoked_at = now() where id = t.connection_id;
    return false;
  end if;
  update user_agent_tokens set used_at = coalesce(used_at, now()) where token_hash = p_refresh_hash;
  perform user_agent_issue(v_connection, p_access_hash, p_new_refresh_hash);
  return true;
end $$;

-- Hvem et gyldig tilgangstoken hører til. Tomt svar når det er ukjent, utløpt eller trukket tilbake. `limited` når tilkoblingen har brukt opp kallene sine dette minuttet, så en løpsk agent ikke
-- belaster nettstedet.
create or replace function user_agent_authenticate(p_token_hash text)
returns table (connection_id uuid, user_id uuid, scope text, limited boolean) language plpgsql as $$
declare c_max_per_minute constant integer := 60;
begin
  perform user_agent_require_enabled();
  return query
    update user_agent_connections k
      set minute_calls = case
            when date_trunc('minute', k.last_used_at) = date_trunc('minute', now()) then k.minute_calls + 1
            else 1
          end,
          last_used_at = now()
      from user_agent_tokens t
      where t.token_hash = p_token_hash and t.kind = 'access' and t.expires_at > now()
        and k.id = t.connection_id and k.revoked_at is null
      returning k.id, k.user_id, k.scope, k.minute_calls > c_max_per_minute;
end $$;

do $$
declare
  fn text;
  tbl text;
  grantee text;
begin
  foreach fn in array array[
    'user_agent_enabled()',
    'user_agent_require_enabled()',
    'user_agent_issue(user_agent_connections, text, text)',
    'user_agent_exchange(text, text, text, text, text, text)',
    'user_agent_refresh(text, text, text, text)',
    'user_agent_authenticate(text)'
  ] loop
    execute format('revoke execute on function %s from public', fn);
    foreach grantee in array array['anon', 'authenticated'] loop
      if to_regrole(grantee) is not null then
        execute format('revoke execute on function %s from %I', fn, grantee);
      end if;
    end loop;
    if to_regrole('service_role') is not null then
      execute format('grant execute on function %s to service_role', fn);
    end if;
  end loop;
  foreach tbl in array array['user_agent_access', 'user_agent_connections', 'user_agent_tokens'] loop
    execute format('revoke all on %I from public', tbl);
    foreach grantee in array array['anon', 'authenticated'] loop
      if to_regrole(grantee) is not null then execute format('revoke all on %I from %I', tbl, grantee); end if;
    end loop;
    if to_regrole('service_role') is not null then
      execute format('grant select, insert, update, delete on %I to service_role', tbl);
    end if;
  end loop;
end $$;
