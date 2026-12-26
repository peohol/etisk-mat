-- ADR 0184 pkt. 14: repo-eier avgjorde 2026-12-26 at «1 bunt», «1 brød» og andre hele salgsenheter uten vekt
-- i kilden får vekten av en vanlig norsk butikkvare. Tillatelsen ligger som `grants` på det valgte svaret;
-- svarteksten tolkes aldri, og vekten hentes av koden fra varen.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml), ETTER at Vercel har rullet ut
-- koden: eldre kode kjenner ikke `whole_item_weight` og ville ikke kunnet lese reglene.
--
-- Bundet til id, status decided og valgt svar 0, og bare når valget ikke har grants fra før (idempotent).
--   4e665527 «Skal regelen om vanlig norsk pakke også gjelde «1 bunt» og «1 brød»?» → «Ja, også bunt og brød»
update agent_clarifications
set options = jsonb_set(options, '{0,grants}', '["whole_item_weight"]'::jsonb),
    updated_at = now()
where id = '4e665527-8c8e-4db2-a454-b3da8268f12f'
  and status = 'decided'
  and chosen_option = 0
  and not (options -> 0 ? 'grants');

-- Kodeendringen regelen viser til, er gjort. Resten av svaret er uendret.
update agent_clarifications
set answer = replace(answer, ' Krever en kodeendring hos Dev.', ''),
    updated_at = now()
where id = '4e665527-8c8e-4db2-a454-b3da8268f12f'
  and status = 'decided'
  and chosen_option = 0
  and answer like '% Krever en kodeendring hos Dev.%';
