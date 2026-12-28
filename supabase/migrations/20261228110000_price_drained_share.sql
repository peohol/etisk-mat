-- #870: ny lovlig verdi for weight_source: 'drained_share' (vekten uten væske, regnet fra andelen produsenten oppgir i
-- ingredienslisten). Bare en utvidelse: eksisterende rader er gyldige, og bare ny kode skriver verdien.
-- `not valid`: CHECK-en legges til i flere migrasjoner som kjøres på nytt.
alter table public.ingredient_price_snapshots
  drop constraint if exists ingredient_price_snapshots_weight_source_check;
alter table public.ingredient_price_snapshots
  add constraint ingredient_price_snapshots_weight_source_check
  check (weight_source in ('field', 'name', 'drained', 'drained_estimated', 'drained_share', 'other_store')) not valid;
