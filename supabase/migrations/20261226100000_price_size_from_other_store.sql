-- #642: ny lovlig verdi for weight_source: 'other_store' (pakningsstørrelsen andre butikker oppgir for samme
-- strekkode). Bare en utvidelse: eksisterende rader er gyldige, og bare ny kode skriver verdien.
-- `not valid`: CHECK-en legges til i flere migrasjoner som kjøres på nytt.
alter table public.ingredient_price_snapshots
  drop constraint if exists ingredient_price_snapshots_weight_source_check;
alter table public.ingredient_price_snapshots
  add constraint ingredient_price_snapshots_weight_source_check
  check (weight_source in ('field', 'name', 'drained', 'drained_estimated', 'other_store')) not valid;
