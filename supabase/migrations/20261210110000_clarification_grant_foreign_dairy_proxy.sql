-- ADR 0190 pkt. 7: repo-eier svarte 2026-12-10 på et beslutningskort at parmesan og annen importert ost
-- av kumelk skal få dyrevelferd fra norsk melkeku som tydelig merket stedfortreder. Regelen gjelder
-- kategorien meieri og dimensjonen dyrevelferd. Det valgte svaret får `grants: ["foreign_dairy_proxy"]`,
-- så koden kan slippe hullet gjennom. Svarteksten tolkes aldri.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml).
--
-- Bundet til id, status decided og valgt svar 0, og bare når valget ikke har grants fra før (idempotent).
--   8aa092ba «Importert ost og meieri (f.eks. parmesan) står uten dyrevelferd» → «Ja, som stedfortreder»
update agent_clarifications
set options = jsonb_set(options, '{0,grants}', '["foreign_dairy_proxy"]'::jsonb),
    updated_at = now()
where id = '8aa092ba-7a99-4ba9-b313-1d4414880323'
  and status = 'decided'
  and chosen_option = 0
  and not (options -> 0 ? 'grants');
