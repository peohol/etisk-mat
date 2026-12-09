-- ADR 0184: tre avgjorte regler fra «Spørsmål til deg» 2026-12-09 gir eksplisitt lov til å godta en
-- oppskriftslinje uten mengde. Tillatelsen ligger som `grants` på det valgte svaret (svarteksten tolkes
-- aldri). Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml).
--
-- Bundet til id OG valgt svar 0, og bare når valget ikke allerede har grants (idempotent). Rører ingen
-- andre rader eller felt.
--   6b54d4c1 «etter smak» / «til dryssing»: Tillat uten mengde
--   ca1e3124 ferske urter uten mengde: Tillat uten mengde (valgfrie urter fjernes – står i svaret)
--   02565d9c valgfritt krydder: Som «etter smak»
update agent_clarifications
set options = jsonb_set(options, '{0,grants}', '["accept_unspecified"]'::jsonb),
    updated_at = now()
where id in (
    '6b54d4c1-9767-4359-b4e1-ace0a89ec0de',
    'ca1e3124-f444-4408-900e-8627e70df70d',
    '02565d9c-b842-4621-984d-d3e467ace0e8'
  )
  and status = 'decided'
  and chosen_option = 0
  and not (options -> 0 ? 'grants');
