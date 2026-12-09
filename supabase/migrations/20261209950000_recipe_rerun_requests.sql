-- Trinn C (ADR 0181): kjøringslås for oppskrifter som er sendt til ny kjøring.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml).
--
-- Pilotfunn 2026-12-09: løsninger som ble godkjent MENS en kjøring pågikk, ble verken tatt med i den
-- kjøringen eller fanget opp etterpå, fordi kjøringen laget problemlista på nytt. Når koordinatoren ber
-- om en ny kjøring, lagres derfor én rad per oppskrift med et fingeravtrykk av oppskriftens filer slik
-- de var da. Så lenge filene er uendret (kjørings-PR-en er ikke merget) og forespørselen er fersk, er
-- oppskriften låst: ingen nye løsninger lagres, og ingen ny kjøring bes om for den.
--
-- Låsen tas atomisk FØR kjøringen sendes: unikheten på (candidate_id, baseline) gjør at bare én
-- forespørsel får raden; en samtidig forespørsel for samme oppskrift og filer ser at den alt kjører.
-- Raden slettes bare av den som satte den inn, når kjøringen likevel ikke ble sendt, og utløpte rader
-- (eldre enn 12 timer) for en oppskrift ryddes før en ny lås tas.
--
-- Additivt: én ny tabell. RLS på uten policyer (server-only via service_role), som øvrige agenttabeller.

create table if not exists recipe_rerun_requests (
  id            uuid primary key default gen_random_uuid(),
  candidate_id  text not null check (length(btrim(candidate_id)) between 1 and 200),
  -- sha256 (hex) av oppskriften og problemlista i fil-køen da kjøringen ble bedt om.
  baseline      text not null check (baseline ~ '^[0-9a-f]{64}$'),
  requested_by  text not null check (length(requested_by) between 1 and 200),
  requested_at  timestamptz not null default now(),
  constraint recipe_rerun_requests_candidate_baseline_uq unique (candidate_id, baseline)
);
alter table recipe_rerun_requests enable row level security;
revoke all on recipe_rerun_requests from anon, authenticated;

create index if not exists recipe_rerun_requests_recent_idx
  on recipe_rerun_requests (requested_at desc);
