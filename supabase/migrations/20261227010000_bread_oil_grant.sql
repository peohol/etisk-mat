-- ADR 0184 pkt. 16: repo-eier avgjorde 2026-12-26 at olje som helles over brød uten oppgitt mengde regnes
-- med 8 g per 100 g brød, regnet ut av koden og vist som anslag. Tillatelsen ligger som `grants` på det
-- valgte svaret; svarteksten tolkes aldri.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml), ETTER at Vercel har rullet ut
-- koden: eldre kode kjenner ikke `bread_oil_estimate` og ville ikke kunnet lese reglene.
--
-- Bundet til id, status decided og valgt svar 0, og bare når valget ikke har grants fra før (idempotent).
--   e0431b1b «Hvor mye olivenolje regner vi med når den skal helles rikelig over brød …?» → «8 g per 100 g
--   brød (anslag)»
update agent_clarifications
set options = jsonb_set(options, '{0,grants}', '["bread_oil_estimate"]'::jsonb),
    updated_at = now()
where id = 'e0431b1b-60be-43fa-97c8-bf3b0e350abe'
  and status = 'decided'
  and chosen_option = 0
  and not (options -> 0 ? 'grants');

-- Kodeendringen regelen viser til, er gjort. Resten av svaret er uendret.
update agent_clarifications
set answer = replace(answer, ' Krever en kodeendring hos Dev.', ''),
    updated_at = now()
where id = 'e0431b1b-60be-43fa-97c8-bf3b0e350abe'
  and status = 'decided'
  and chosen_option = 0
  and answer like '% Krever en kodeendring hos Dev.%';
