-- ADR 0184: regelen fra «Spørsmål til deg» 2026-12-09 om at ferske urter får klimatall fra «andre
-- grønnsaker» (stedfortreder), gir eksplisitt lov til å fylle det ærlige miljøhullet (ADR 0074) for
-- urtene i virkeområdet. Tillatelsen ligger som `grants` på det valgte svaret; svarteksten tolkes aldri.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml).
--
-- Bundet til id, status decided og valgt svar 0, og bare når valget ikke har grants fra før (idempotent).
--   2ee2b97e «Skal ferske urter få klimatall fra «andre grønnsaker»?» → «Andre grønnsaker»
update agent_clarifications
set options = jsonb_set(options, '{0,grants}', '["fill_environment_hole"]'::jsonb),
    updated_at = now()
where id = '2ee2b97e-c680-48fd-8a75-e16299518a9b'
  and status = 'decided'
  and chosen_option = 0
  and not (options -> 0 ? 'grants');
