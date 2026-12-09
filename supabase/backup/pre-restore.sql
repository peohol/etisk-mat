-- Kjøres i måldatabasen FØR schema.sql ved gjenoppretting (se docs/runbooks/sikkerhetskopi-og-gjenoppretting.md).
--
-- Hvorfor: Et nytt Supabase-prosjekt har standardrettigheter som gir anon/authenticated tilgang til
-- ALLE nye tabeller, visninger og funksjoner i public. Migrasjonene våre har fjernet disse
-- (f.eks. 20260705130000_revoke_function_execute_from_client_roles.sql), men pg_dump skriver bare
-- GRANT-er, ikke de REVOKE-ene som trengs mot et nytt prosjekts standard. Uten dette steget ville en
-- gjenopprettet database åpnet server-only funksjoner og visninger for innloggede og anonyme brukere.
--
-- Steget nuller standardrettighetene for klient- og tjenesterollene. schema.sql gir deretter
-- nøyaktig de rettighetene kilden hadde, og setter selv kildens standardrettigheter til slutt.
-- Gjenopprettingstesten i backup-workflowen sammenligner skjemaet etterpå og feiler ved avvik.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;
