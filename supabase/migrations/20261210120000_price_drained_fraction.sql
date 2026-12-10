-- ADR 0191: oliven i lake uten oppgitt avrent vekt prises med standardens minste avrente andel (Codex
-- CXS 66-1981, tabell 5), når en avgjort regel gir lov. Kjøres MOT DEV via GitHub Actions
-- (migrate-supabase-development.yml).
--
-- 1) Ny lovlig verdi for weight_source: 'drained_estimated' (avrent vekt anslått med kildebelagt andel).
--    `not valid`: CHECK-en legges til i flere migrasjoner som kjøres på nytt.
alter table public.ingredient_price_snapshots
  drop constraint if exists ingredient_price_snapshots_weight_source_check;
alter table public.ingredient_price_snapshots
  add constraint ingredient_price_snapshots_weight_source_check
  check (weight_source in ('field', 'name', 'drained', 'drained_estimated')) not valid;

-- 2) Regelen 11c5fc94 «Hvordan finner vi prisen på oliven uten lake?» ble avgjort med «Fast avrent
--    andel». Det valgte svaret får `grants: ["drained_fraction"]`. Bundet til id, status decided og valgt
--    svar 0, og bare når valget ikke har grants fra før (idempotent). Tallet står aldri i regelen.
update agent_clarifications
set options = jsonb_set(options, '{0,grants}', '["drained_fraction"]'::jsonb),
    updated_at = now()
where id = '11c5fc94-936d-4bac-bfc2-923a87645e22'
  and status = 'decided'
  and chosen_option = 0
  and not (options -> 0 ? 'grants');
