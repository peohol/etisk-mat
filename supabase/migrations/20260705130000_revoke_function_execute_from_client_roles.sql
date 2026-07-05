-- Fjerner EXECUTE på ALLE public-funksjoner fra klientrollene anon/authenticated – eksplisitt, ikke
-- bare via `revoke ... from public`.
--
-- Bakgrunn (defense-in-depth): I et ekte Supabase-prosjekt kjører bootstrappen
-- `alter default privileges in schema public grant execute on functions to anon, authenticated`.
-- Funksjoner som opprettes får da en EKSPLISITT EXECUTE-grant til anon/authenticated i TILLEGG til
-- den innebygde PUBLIC-granten. `revoke execute ... from public` (som hver RPC-migrasjon gjør) fjerner
-- kun PUBLIC-granten – de eksplisitte anon/authenticated-grantene overlever. RPC-ene våre er alle
-- server-only (kalles kun via service_role), så klientrollene skal ikke ha EXECUTE i det hele tatt.
--
-- I dag er dette ufarlig fordi funksjonene er SECURITY INVOKER og hver tabell har RLS uten policy
-- (så et anon/authenticated-kall stoppes uansett av RLS). Men det blir en privilegie-eskalering i det
-- øyeblikk en funksjon gjøres SECURITY DEFINER. Vi lukker hullet for ALLE eksisterende funksjoner nå.
--
-- `alter default privileges ... revoke ... from anon/authenticated` nøytraliserer i tillegg den
-- EKSPLISITTE anon/authenticated-default-granten Supabase-bootstrappen setter, for fremtidige
-- funksjoner. (Den innebygde PUBLIC-default-granten dekkes fortsatt av konvensjonen «revoke execute
-- ... from public» i hver RPC-migrasjon, som verify.sql håndhever for det kjente funksjonssettet.)
--
-- Idempotent og trygt i plain-Postgres-CI: guardet på at rollene finnes (to_regrole).

do $$
begin
  if to_regrole('anon') is not null then
    execute 'revoke execute on all functions in schema public from anon';
    execute 'alter default privileges in schema public revoke execute on functions from anon';
  end if;
  if to_regrole('authenticated') is not null then
    execute 'revoke execute on all functions in schema public from authenticated';
    execute 'alter default privileges in schema public revoke execute on functions from authenticated';
  end if;
end $$;
