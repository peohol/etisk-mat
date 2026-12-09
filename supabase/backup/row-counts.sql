-- Eksakt radtelling per tabell i alle brukerskjemaer (public, auth, storage m.fl.).
-- Brukes av .github/workflows/backup-supabase-dev.yml til å sammenligne kilde og gjenopprettet kopi.
-- Kun lesing. Utdata: én linje per tabell, "skjema.tabell|antall", sortert.
select format('%s.%s|%s', n.nspname, c.relname,
  (xpath('/row/n/text()',
    query_to_xml(format('select count(*) as n from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text)
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p')
  and not c.relispartition
  and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast')
  and n.nspname not like 'pg_temp%'
order by 1;
