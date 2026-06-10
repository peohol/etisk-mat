-- Utvider EvidenceValueUnit med Welfare Quality-enhetene wq_feeding, wq_environment, wq_health,
-- wq_behaviour og wq_slaughter (speiler Zod-enumet i packages/domain; se ADR 0034). Oppdaterer KUN
-- CHECK-constrainten på evidence_items.value_unit – ingen annen tabellendring. Kjøres MANUELT etter
-- tidligere migrasjoner. Ingen tilkobling fra repoet.
--
-- Samme drop + add-mønster som 20260607210000 (idempotent).

alter table evidence_items drop constraint if exists evidence_items_value_unit_check;

alter table evidence_items add constraint evidence_items_value_unit_check check (
  value_unit in (
    'g','mg','µg','kcal','kJ',
    'g_protein','g_fat','g_carbohydrate','g_fiber','g_salt','g_sugar','g_saturated_fat',
    'kg_co2e','l_water','m2_land',
    'wq_feeding','wq_environment','wq_health','wq_behaviour','wq_slaughter',
    'nok','unknown'
  )
);
