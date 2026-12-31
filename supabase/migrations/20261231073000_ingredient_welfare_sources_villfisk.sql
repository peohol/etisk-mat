-- Legger til 'villfisk' (villfanget fisk, #1013, ADR 20261231-gx7y) i CHECK-en for kildedyr på
-- ingredient_welfare_sources.source_animal. Lista er et supersett av den gamle, så koden som kjører, virker
-- som før. Hold i synk med packages/domain/src/welfareSource.ts.

alter table ingredient_welfare_sources
  drop constraint if exists ingredient_welfare_sources_source_animal_vocab;

alter table ingredient_welfare_sources
  add constraint ingredient_welfare_sources_source_animal_vocab
  check (source_animal in (
    'melkeku', 'verpehøne', 'oppdrettslaks', 'sau', 'lam', 'geit', 'gris', 'slaktekylling',
    'kalkun', 'and', 'storfe', 'villfisk'
  )) not valid;
