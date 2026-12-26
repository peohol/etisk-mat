-- ADR 0184 pkt. 13 (#728): repo-eier avgjorde 2026-12-26 at smør og olje til steking i panne eller på brød
-- uten oppgitt mengde regnes ut fra Matvaretabellen og vises som anslag. Svaret ble lagret med
-- `standard_portion` (én porsjon per person), som er en annen utregning, fordi tillatelsen ikke fantes ennå.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml), ETTER at Vercel har rullet ut
-- koden: eldre kode kjenner ikke `cooking_fat_estimate` og ville ikke kunnet lese reglene.
--
-- Bundet til id, status decided, valgt svar 0 og den gamle tillatelsen (idempotent).
--   ede46865 «Hvor mye smør eller olje blir med i maten når vi steker i panne …?» → «Regn med fett fra
--   Matvaretabellen»
update agent_clarifications
set options = jsonb_set(options, '{0,grants}', '["cooking_fat_estimate"]'::jsonb),
    updated_at = now()
where id = 'ede46865-07a5-47ef-9493-2158722241b8'
  and status = 'decided'
  and chosen_option = 0
  and options -> 0 -> 'grants' = '["standard_portion"]'::jsonb;

-- Setningen om at oppskriftene venter på koden, gjelder ikke lenger. Resten av svaret er uendret.
update agent_clarifications
set answer = replace(answer, 'Koden regner ut mengden, og oppskriftene venter til Dev har laget det.', 'Koden regner ut mengden.'),
    updated_at = now()
where id = 'ede46865-07a5-47ef-9493-2158722241b8'
  and status = 'decided'
  and chosen_option = 0
  and answer like '%oppskriftene venter til Dev har laget det.%';
