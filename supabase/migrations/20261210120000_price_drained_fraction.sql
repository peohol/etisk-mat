-- ADR 0191: oliven i lake uten oppgitt avrent vekt prises med USDA-standardens minste avrente andel
-- (§ 52.3755), når en avgjort regel gir lov. ADR 0190 pkt. 8–9: to nye regler. Kjøres MOT DEV via GitHub Actions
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

-- 3) ADR 0190 pkt. 8: «Trenger hele krydder som fjernes før servering, en vekt?» (4ea97974) ble avgjort
--    med «Ja, slipper vekt» → `grants: ["counted_spice_without_weight"]`.
update agent_clarifications
set options = jsonb_set(options, '{0,grants}', '["counted_spice_without_weight"]'::jsonb),
    updated_at = now()
where id = '4ea97974-9d93-4424-998d-894fe7912aab'
  and status = 'decided'
  and chosen_option = 0
  and not (options -> 0 ? 'grants');

-- 4) ADR 0190 pkt. 9: «Trenger smakstilsetninger i teskjemengder næringstall?» (efd46982) ble avgjort med
--    «Ja, ikke aktuelt» → `grants: ["allow_not_applicable"]`.
update agent_clarifications
set options = jsonb_set(options, '{0,grants}', '["allow_not_applicable"]'::jsonb),
    updated_at = now()
where id = 'efd46982-deaf-43d8-a829-1ce5c092fe95'
  and status = 'decided'
  and chosen_option = 0
  and not (options -> 0 ? 'grants');
