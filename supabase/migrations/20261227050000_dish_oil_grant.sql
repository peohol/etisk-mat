-- ADR 0184 pkt. 17: repo-eier avgjorde 2026-12-26 at olje som dryppes over en salat eller en annen ferdig rett
-- uten oppgitt mengde, regnes som 5 g per porsjon, regnet ut av koden og vist som anslag. Tillatelsen ligger
-- som `grants` på det valgte svaret; svarteksten tolkes aldri.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml), ETTER at Vercel har rullet ut
-- koden: eldre kode kjenner ikke `dish_oil_estimate` og ville ikke kunnet lese reglene.
--
-- Bundet til id, status decided og valgt svar 0, og bare når valget ikke har grants fra før (idempotent).
--   92d106c8 «Hvor mye olje regner vi med når den skal dryppes over en salat …?» → «5 g per porsjon (anslag)»
update agent_clarifications
set options = jsonb_set(options, '{0,grants}', '["dish_oil_estimate"]'::jsonb),
    updated_at = now()
where id = '92d106c8-e194-472d-aa9a-59b30c4c006f'
  and status = 'decided'
  and chosen_option = 0
  and not (options -> 0 ? 'grants');

-- Kodeendringen regelen viser til, er gjort. Resten av svaret er uendret.
update agent_clarifications
set answer = replace(answer, ' Krever en kodeendring hos Dev.', ''),
    updated_at = now()
where id = '92d106c8-e194-472d-aa9a-59b30c4c006f'
  and status = 'decided'
  and chosen_option = 0
  and answer like '% Krever en kodeendring hos Dev.%';
