-- #941: en næringsrad kan også være fra USDA FoodData Central, når Matvaretabellen mangler matvaren.
--
-- Bare en utvidelse, så rekkefølgen mot utrullingen er fri: ingen rad får kilden før en agent har brukt den nye
-- koden, og koden som kjører fra før, hopper over rader den ikke kjenner. USDA er bare godkjent for næring, så
-- en rad derfra kan ikke låne bort vekt. Idempotent.
alter table ingredient_nutrition_snapshots
  drop constraint if exists ingredient_nutrition_snapshots_source_record_id_check;
alter table ingredient_nutrition_snapshots
  drop constraint if exists ingredient_nutrition_snapshots_source_vocab;
alter table ingredient_nutrition_snapshots
  add constraint ingredient_nutrition_snapshots_source_vocab
  check (
    source_record_id = 'src-matvaretabellen'
    or (source_record_id = 'src-usda-fooddata-central' and used_for = 'nutrition')
  );
