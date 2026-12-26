-- Bildeforslag fra ChatGPT og innlogging for ChatGPT (#812). Bestilt av repo-eier 2026-12-26.
--
-- 1. `entity_image_candidates`: private bildeforslag som venter på repo-eier. Et forslag blir først synlig
--    når det godkjennes i admin (`approve_image_candidate`). ChatGPT kan bare legge inn forslag.
-- 2. `agent_oauth_tokens`: koder og tokener når ChatGPT kobles til med innlogging. En tilkobling er en rad i
--    `agent_keys`, så rolle, logg og tilbakekalling virker som for de andre nøklene.
-- 3. Testnøkkelen fra forsøket (#780) trekkes tilbake. Nøkkelen lå i adressen, og rollen kan nå lagre.
--
-- Kjøres etter at koden som bruker funksjonene er rullet ut. Additivt; RLS uten policyer (bare service_role).

-- 1. Bildeforslag ------------------------------------------------------------------------------------------

create table if not exists entity_image_candidates (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('recipe', 'ingredient')),
  entity_id text not null check (length(entity_id) between 1 and 200),
  -- Sti i den private bucketen `image-candidates`. Fila slettes når forslaget er avgjort.
  storage_path text not null unique,
  alt_text text not null check (length(alt_text) between 1 and 500),
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  -- Sporbarhet: kontrollsummen av fila slik den kom fra ChatGPT, og stilreglene som gjaldt.
  source_sha256 text not null check (source_sha256 ~ '^[0-9a-f]{64}$'),
  prompt_version text not null,
  submitted_by uuid not null references agent_keys (id),
  submitted_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decided_at timestamptz,
  decided_by text,
  decision_note text check (length(decision_note) <= 500),
  constraint entity_image_candidates_decision check ((status = 'pending') = (decided_at is null))
);
alter table entity_image_candidates enable row level security;
create index if not exists entity_image_candidates_status_idx
  on entity_image_candidates (status, submitted_at desc);
-- Samme fil til samme motiv er samme forslag, så et nytt forsøk etter et avbrudd ikke gir en dublett.
create unique index if not exists entity_image_candidates_pending_uq
  on entity_image_candidates (entity_type, entity_id, source_sha256) where status = 'pending';

-- Legger inn ett forslag. `created: false` betyr at det samme bildet alt venter.
create or replace function submit_image_candidate(candidate jsonb, p_submitted_by uuid)
returns jsonb language plpgsql as $$
declare
  v_id uuid;
  -- Høyst så mange ubehandlede forslag, så en løpsk økt ikke fyller lagringen.
  c_max_per_entity constant integer := 5;
  c_max_total constant integer := 100;
begin
  perform pg_advisory_xact_lock(hashtext('entity_image_candidates'));
  select id into v_id from entity_image_candidates
    where status = 'pending' and entity_type = candidate->>'entityType'
      and entity_id = candidate->>'entityId' and source_sha256 = candidate->>'sourceSha256';
  if found then
    return jsonb_build_object('ok', true, 'id', v_id, 'created', false);
  end if;
  if (select count(*) from entity_image_candidates where status = 'pending') >= c_max_total
     or (select count(*) from entity_image_candidates where status = 'pending'
           and entity_type = candidate->>'entityType'
           and entity_id = candidate->>'entityId') >= c_max_per_entity then
    return jsonb_build_object('ok', false, 'code', 'too_many_pending');
  end if;
  insert into entity_image_candidates (
    entity_type, entity_id, storage_path, alt_text, width, height, source_sha256, prompt_version, submitted_by
  ) values (
    candidate->>'entityType', candidate->>'entityId', candidate->>'storagePath', candidate->>'altText',
    (candidate->>'width')::integer, (candidate->>'height')::integer, candidate->>'sourceSha256',
    candidate->>'promptVersion', p_submitted_by
  ) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'created', true);
end $$;

-- Tar et forslag i bruk. `p_expected_path` er bildet redaktøren så (null = ikke noe bilde): er det byttet i
-- mellomtiden, avvises godkjenningen i stedet for å overskrive det nye. Andre forslag til samme motiv avslås,
-- uten merknad, siden de ikke er vurdert som dårlige.
create or replace function approve_image_candidate(
  p_id uuid, p_public_path text, p_alt_text text, p_expected_path text, p_decided_by text
) returns jsonb language plpgsql as $$
declare
  c entity_image_candidates;
  v_current text;
  v_removed jsonb;
begin
  -- Samme lås som innsending og andre godkjenninger, så to samtidige godkjenninger ikke begge går gjennom.
  perform pg_advisory_xact_lock(hashtext('entity_image_candidates'));
  select * into c from entity_image_candidates where id = p_id for update;
  if not found or c.status <> 'pending' then
    return jsonb_build_object('ok', false, 'code', 'not_pending');
  end if;
  -- Hele tabellen, ikke bare raden: mangler motivet bilde, finnes det ingen rad å låse, og et bilde lagret
  -- samtidig fra oppskrifts- eller ingredienssiden ville blitt overskrevet. Lesing går som vanlig imens.
  lock table entity_images in share row exclusive mode;
  select storage_path into v_current from entity_images
    where entity_type = c.entity_type and entity_id = c.entity_id;
  if v_current is distinct from p_expected_path then
    return jsonb_build_object('ok', false, 'code', 'image_changed');
  end if;
  perform upsert_entity_image(jsonb_build_object(
    'entityType', c.entity_type, 'entityId', c.entity_id, 'storagePath', p_public_path,
    'altText', p_alt_text, 'width', c.width, 'height', c.height,
    'sourceKind', 'ai_generated', 'provenanceRunId', c.id::text
  ));
  update entity_image_candidates
    set status = 'approved', alt_text = p_alt_text, decided_at = now(), decided_by = p_decided_by
    where id = c.id;
  with others as (
    update entity_image_candidates
      set status = 'rejected', decided_at = now(), decided_by = p_decided_by
      where status = 'pending' and entity_type = c.entity_type and entity_id = c.entity_id
      returning storage_path
  )
  select coalesce(jsonb_agg(storage_path), '[]'::jsonb) into v_removed from others;
  return jsonb_build_object('ok', true, 'candidatePaths', v_removed || to_jsonb(c.storage_path),
                            'replacedPath', v_current);
end $$;

create or replace function reject_image_candidate(p_id uuid, p_note text, p_decided_by text)
returns jsonb language plpgsql as $$
declare v_path text;
begin
  update entity_image_candidates
    set status = 'rejected', decided_at = now(), decided_by = p_decided_by, decision_note = p_note
    where id = p_id and status = 'pending'
    returning storage_path into v_path;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_pending'); end if;
  return jsonb_build_object('ok', true, 'candidatePath', v_path);
end $$;

-- Privat bucket: ingen offentlig lesing og ingen policyer. Admin ser bildene med kortlivede signerte lenker.
-- Betinget fordi migrasjons-CI kjører mot ren Postgres uten `storage`.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('image-candidates', 'image-candidates', false, 5242880, array['image/webp'])
    on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;

-- 2. Innlogging for ChatGPT (OAuth 2.1 med PKCE) -----------------------------------------------------------

-- Satt når nøkkelen er en tilkobling laget med innlogging; null for nøkler som er utstedt for hånd.
alter table agent_keys add column if not exists oauth_client_id text;

create table if not exists agent_oauth_tokens (
  -- Bare SHA-256 lagres, som for nøklene.
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  kind text not null check (kind in ('code', 'access', 'refresh')),
  client_id text not null,
  -- Tilkoblingen. En kode får den først når den veksles inn.
  key_id uuid references agent_keys (id),
  redirect_uri text,
  code_challenge text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  constraint agent_oauth_tokens_code check (
    (kind = 'code') = (redirect_uri is not null and code_challenge is not null)
  ),
  constraint agent_oauth_tokens_key check (kind = 'code' or key_id is not null)
);
alter table agent_oauth_tokens enable row level security;
create index if not exists agent_oauth_tokens_key_idx on agent_oauth_tokens (key_id);

create or replace function agent_oauth_issue(
  p_key_id uuid, p_client_id text, p_access_hash text, p_refresh_hash text
) returns void language sql as $$
  insert into agent_oauth_tokens (token_hash, kind, client_id, key_id, expires_at) values
    (p_access_hash, 'access', p_client_id, p_key_id, now() + interval '1 hour'),
    (p_refresh_hash, 'refresh', p_client_id, p_key_id, now() + interval '90 days')
$$;

-- Veksler en godkjent kode inn i en tilkobling. En kode brukt to ganger kan være stjålet, så tilkoblingen
-- den ga, trekkes da tilbake. Bare én tilkobling gjelder om gangen: en ny erstatter den forrige.
create or replace function agent_oauth_exchange(
  p_code_hash text, p_client_id text, p_redirect_uri text, p_code_challenge text,
  p_label text, p_access_hash text, p_refresh_hash text
) returns boolean language plpgsql as $$
declare
  c agent_oauth_tokens;
  v_key uuid;
begin
  -- Én innveksling om gangen, ellers kan to koder samtidig gi hver sin aktive tilkobling.
  perform pg_advisory_xact_lock(hashtext('agent_oauth_exchange'));
  select * into c from agent_oauth_tokens where token_hash = p_code_hash and kind = 'code' for update;
  if not found then return false; end if;
  if c.used_at is not null then
    update agent_keys set revoked_at = now() where id = c.key_id and revoked_at is null;
    return false;
  end if;
  if c.expires_at < now() or c.client_id <> p_client_id or c.redirect_uri <> p_redirect_uri
     or c.code_challenge <> p_code_challenge then
    return false;
  end if;
  update agent_keys set revoked_at = now() where oauth_client_id is not null and revoked_at is null;
  -- Nøkkelhashen er av en verdi ingen kjenner: tilkoblingen kan bare brukes med tokenene.
  insert into agent_keys (label, role, key_hash, oauth_client_id)
    values (p_label, 'bilder',
            encode(sha256((gen_random_uuid()::text || gen_random_uuid()::text)::bytea), 'hex'), p_client_id)
    returning id into v_key;
  update agent_oauth_tokens set used_at = now(), key_id = v_key where token_hash = p_code_hash;
  perform agent_oauth_issue(v_key, p_client_id, p_access_hash, p_refresh_hash);
  delete from agent_oauth_tokens where expires_at < now() - interval '1 day';
  return true;
end $$;

-- Fornyer en tilkobling. Fornyelsestokenet byttes hver gang. Gjenbruk innen ett minutt godtas (klienten kan ha
-- mistet svaret); senere gjenbruk kan være tyveri, og da trekkes tilkoblingen tilbake.
create or replace function agent_oauth_refresh(
  p_refresh_hash text, p_client_id text, p_access_hash text, p_new_refresh_hash text
) returns boolean language plpgsql as $$
declare r agent_oauth_tokens;
begin
  select t.* into r from agent_oauth_tokens t
    join agent_keys k on k.id = t.key_id and k.revoked_at is null
    where t.token_hash = p_refresh_hash and t.kind = 'refresh' for update of t;
  if not found or r.expires_at < now() or r.client_id <> p_client_id then return false; end if;
  if r.used_at < now() - interval '1 minute' then
    update agent_keys set revoked_at = now() where id = r.key_id;
    return false;
  end if;
  update agent_oauth_tokens set used_at = coalesce(used_at, now()) where token_hash = p_refresh_hash;
  perform agent_oauth_issue(r.key_id, p_client_id, p_access_hash, p_new_refresh_hash);
  return true;
end $$;

-- Hvilken nøkkel et gyldig tilgangstoken hører til.
create or replace function agent_key_for_access_token(p_token_hash text)
returns table (id uuid, label text, role text) language sql stable as $$
  select k.id, k.label, k.role
  from agent_oauth_tokens t join agent_keys k on k.id = t.key_id
  where t.token_hash = p_token_hash and t.kind = 'access' and t.expires_at > now() and k.revoked_at is null
$$;

-- 3. Testnøkkelen fra forsøket -----------------------------------------------------------------------------

update agent_keys set revoked_at = now()
  where key_hash = 'fdd6c5a54c3d0ff795d5ec680393738bf76bc70c7626d69128cd47fc23c624fe' and revoked_at is null;

do $$
declare fn text;
begin
  foreach fn in array array[
    'submit_image_candidate(jsonb, uuid)',
    'approve_image_candidate(uuid, text, text, text, text)',
    'reject_image_candidate(uuid, text, text)',
    'agent_oauth_issue(uuid, text, text, text)',
    'agent_oauth_exchange(text, text, text, text, text, text, text)',
    'agent_oauth_refresh(text, text, text, text)',
    'agent_key_for_access_token(text)'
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
