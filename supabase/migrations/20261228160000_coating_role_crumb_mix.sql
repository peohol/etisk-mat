-- #919: olje og annet som er blandet i strøet, får rollen `crumb_mix` og teller med samme andel som strøet.
--
-- Bare en utvidelse. Rekkefølgen mot utrullingen er fri: ingen linjer får rollen før en agent har brukt den nye
-- koden. `not valid`: CHECK-en legges til i flere migrasjoner som kjøres på nytt. Idempotent.
alter table recipe_ingredients drop constraint if exists recipe_ingredients_coating_role_check;
alter table recipe_ingredients
  add constraint recipe_ingredients_coating_role_check
  check (coating_role in ('coated', 'flour', 'flour_mix', 'crumb', 'crumb_mix', 'none')) not valid;
