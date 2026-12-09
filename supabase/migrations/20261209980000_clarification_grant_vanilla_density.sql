-- ADR 0184: regelen fra «Spørsmål til deg» 2026-12-09 om at vaniljeekstrakt regnes som vann (1 g/ml),
-- merket som antakelse, gir eksplisitt lov til å bruke vannets tetthet i prisutregningen når ingen
-- godkjent kilde har tettheten. Tillatelsen ligger som `grants` på det valgte svaret; svarteksten tolkes
-- aldri, og tallet (1 g/ml) står i koden, ikke i regelen.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml).
--
-- Bundet til id, status decided og valgt svar 1, og bare når valget ikke har grants fra før (idempotent).
--   c2f57179 «Hvilken tetthet skal vaniljeekstrakt ha?» → «Som vann (1 g/ml)»
update agent_clarifications
set options = jsonb_set(options, '{1,grants}', '["assume_water_density"]'::jsonb),
    updated_at = now()
where id = 'c2f57179-bd3e-4ad1-8d4f-fae5a529c995'
  and status = 'decided'
  and chosen_option = 1
  and not (options -> 1 ? 'grants');
