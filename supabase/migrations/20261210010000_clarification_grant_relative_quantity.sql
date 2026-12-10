-- ADR 0184 pkt. 9: regelen fra «Spørsmål til deg» 2026-12-09 om relative mengder («ca. ¾ av tomatens
-- vekt») – «La systemet regne ut» – gir eksplisitt lov til at koden regner ut mengden fra den andre
-- linjens kildebelagte vekt. Tillatelsen ligger som `grants` på det valgte svaret; svarteksten tolkes
-- aldri, og faktoren leses av koden fra oppskriftens egen tekst.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml).
--
-- Bundet til id, status decided og valgt svar 0, og bare når valget ikke har grants fra før (idempotent).
--   52df4004 «Kan en mengde regnes ut fra en annen ingrediens, som «¾ av tomatens vekt»?» → «La systemet regne ut»
update agent_clarifications
set options = jsonb_set(options, '{0,grants}', '["relative_quantity"]'::jsonb),
    updated_at = now()
where id = '52df4004-7bdd-4aa5-8b19-b84d60671f14'
  and status = 'decided'
  and chosen_option = 0
  and not (options -> 0 ? 'grants');
