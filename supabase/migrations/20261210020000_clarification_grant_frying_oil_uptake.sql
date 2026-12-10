-- ADR 0184 pkt. 11: regelen «Hvor mye olje regner vi med når noe stekes i frityr?» ble avgjort med
-- «Kildebelagt opptak», og repo-eier valgte 2026-12-10 på et beslutningskort kilden «Falafel-studien
-- (Angor 2023)». Det valgte svaret får `grants: ["frying_oil_uptake"]`, så koden kan regne ut oljen
-- fra det kildebelagte oljeinnholdet i den stekte retten. Tallet står aldri i regelen.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml).
--
-- Bundet til id, status decided og valgt svar 0, og bare når valget ikke har grants fra før (idempotent).
--   fe7a3524 «Hvor mye olje regner vi med når noe stekes i frityr?» → «Kildebelagt opptak»
update agent_clarifications
set options = jsonb_set(options, '{0,grants}', '["frying_oil_uptake"]'::jsonb),
    updated_at = now()
where id = 'fe7a3524-19d2-4e9d-a076-b52bd40a2bff'
  and status = 'decided'
  and chosen_option = 0
  and not (options -> 0 ? 'grants');
