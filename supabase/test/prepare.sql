-- Forbereder en wegwerf-testdatabase slik at Supabase-migrasjonene kan kjøres UTEN et ekte
-- Supabase-prosjekt. Lager rollene migrasjonene refererer, og slår på extension for
-- gen_random_uuid(). Ingen secrets, ingen ekte Supabase.
--
-- - service_role: rollen migrasjonene gir EXECUTE til (server-only RPC).
-- - anon / authenticated: vanlige Supabase-klientroller. Vi lager dem for å kunne VERIFISERE
--   at de IKKE har EXECUTE (dvs. at revoke-en faktisk virker). De brukes ikke ellers.
-- - pgcrypto: gir gen_random_uuid() (brukt som default på agent_outputs). På Postgres 13+
--   finnes funksjonen også i kjernen; extensionen er trygg å ha med uansett.

create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
end $$;

-- Speil Supabase-bootstrappen: der får anon/authenticated EXECUTE på nye public-funksjoner via
-- default-privilegier. Vi setter det samme her FØR migrasjonene, slik at verify.sql sin sjekk
-- («anon/authenticated skal IKKE ha EXECUTE») faktisk tester at den avsluttende revoke-migrasjonen
-- (20260705130000) fjerner de eksplisitte grantene – ikke bare PUBLIC-granten. Uten dette ville CI
-- gitt falsk trygghet (bare-roller uten default-grant gjør `revoke from public` tilstrekkelig).
alter default privileges in schema public grant execute on functions to anon, authenticated;
