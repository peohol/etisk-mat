-- Innlogging med QR-kode: PC-en viser koden, og mobilen, som alt er innlogget, godkjenner (ADR 20261227-te5c).
-- Radene er engangsforespørsler som lever i noen minutter. Bare service_role når dem (RLS uten policyer, og ingen rettigheter til andre).

create table if not exists qr_login_requests (
  id uuid primary key default gen_random_uuid(),
  -- To hemmeligheter, så den som ser QR-koden ikke kan hente innloggingen. Bare SHA-256 lagres.
  approve_hash text not null unique check (approve_hash ~ '^[0-9a-f]{64}$'),
  poll_hash text not null unique check (poll_hash ~ '^[0-9a-f]{64}$'),
  -- Tallet PC-en viser, og de tre mobilen kan velge mellom.
  confirm_number smallint not null,
  choices smallint[] not null,
  device text not null check (length(device) between 1 and 80),
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
  user_id uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint qr_login_requests_choice check (confirm_number = any (choices)),
  constraint qr_login_requests_user check ((status = 'approved') = (user_id is not null))
);
alter table qr_login_requests enable row level security;
revoke all on qr_login_requests from public, anon, authenticated;
create index if not exists qr_login_requests_expires_idx on qr_login_requests (expires_at);
