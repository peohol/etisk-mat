-- ADR 0184 pkt. 12 (#582): repo-eier avgjorde 2026-12-26 at «1 pakke» uten vekt i kilden får vekten av en
-- vanlig norsk pakke. Tillatelsen ligger som `grants` på det valgte svaret; svarteksten tolkes aldri, og
-- vekten hentes av koden fra butikkvaren prisen bygger på.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml), ETTER at Vercel har rullet ut
-- koden: eldre kode kjenner ikke `package_weight` og ville ikke kunnet lese reglene.
--
-- Bundet til id, status decided og valgt svar 0, og bare når valget ikke har grants fra før (idempotent).
--   553684c7 «Hvor mye veier «1 pakke» når kilden ikke oppgir vekten?» → «Vanlig norsk pakke»
update agent_clarifications
set options = jsonb_set(options, '{0,grants}', '["package_weight"]'::jsonb),
    updated_at = now()
where id = '553684c7-e158-47e4-96c4-ed4ba67cde64'
  and status = 'decided'
  and chosen_option = 0
  and not (options -> 0 ? 'grants');
