-- Pris (ADR 0179): varer i lake/olje prises etter avrent vekt når Kassalapp eller varenavnet oppgir den.
-- Utvider lovlige verdier for weight_source med 'drained'. Bare en utvidelse: eksisterende rader er gyldige.
-- `not valid`: migrasjonene kjøres på nytt, og en senere migrasjon utvider listen (ADR 0191).
alter table public.ingredient_price_snapshots
  drop constraint if exists ingredient_price_snapshots_weight_source_check;
alter table public.ingredient_price_snapshots
  add constraint ingredient_price_snapshots_weight_source_check
  check (weight_source in ('field', 'name', 'drained')) not valid;
