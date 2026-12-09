-- Utvider WelfareSourceAnimal-vokabularet med 'gris' og 'slaktekylling' (ADR 0141) på
-- ingredient_welfare_sources.source_animal. Oppdaterer KUN CHECK-constrainten – ingen annen
-- tabellendring. Kjøres mot DEV via GitHub Actions-workflowen (ingen tilkobling fra repoet).
--
-- Bakgrunn: kildedyr-styrt dyrevelferd (ADR 0136) klassifiserer en ingrediens til ETT kildedyr, som
-- avgjør velferdsrubrikken. ADR 0137 la til sau/lam/geit; denne migrasjonen legger til gris (svin) og
-- slaktekylling (broiler), som nå har egne kildebelagte velferdsrubrikker (welfare-rubric-pig@0.1.0,
-- welfare-rubric-broiler@0.1.0). Hold i synk med domeneskjemaet (packages/domain/src/welfareSource.ts).
--
-- CHECK-er kan ikke endres «in place»; vi dropper den og legger den til på nytt med det utvidede
-- vokabularet. Drop if exists + add gjør migrasjonen idempotent. Den nye lista er et supersett av den
-- gamle, så eksisterende rader validerer fortsatt (ingen `not valid` nødvendig).

alter table ingredient_welfare_sources
  drop constraint if exists ingredient_welfare_sources_source_animal_vocab;

alter table ingredient_welfare_sources
  add constraint ingredient_welfare_sources_source_animal_vocab
  check (source_animal in (
    'melkeku', 'verpehøne', 'oppdrettslaks', 'sau', 'lam', 'geit', 'gris', 'slaktekylling'
  )) not valid;
