-- #922: vekten av en skive kan lånes fra en lignende matvare, som vekt per volum og per stykk (ADR 0184 pkt. 15).
--
-- Bare en utvidelse. Rekkefølgen mot utrullingen er fri: ingen rad får bruken før en agent har brukt den nye
-- koden. `not valid`: CHECK-en legges til i flere migrasjoner som kjøres på nytt. Idempotent.
alter table ingredient_nutrition_snapshots
  drop constraint if exists ingredient_nutrition_snapshots_used_for_vocab;
alter table ingredient_nutrition_snapshots
  add constraint ingredient_nutrition_snapshots_used_for_vocab
  check (used_for in ('nutrition', 'volume_weight', 'piece_weight', 'slice_weight')) not valid;
