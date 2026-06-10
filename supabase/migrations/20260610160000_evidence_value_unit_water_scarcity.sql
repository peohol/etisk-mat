-- Utvider EvidenceValueUnit med l_water_scarcity (knapphetsvektet vannbruk, L-ekv per kg; speiler
-- Zod-enumet i packages/domain; se ADR 0040). Foretrekkes over rått l_water i vann-delskåren.
-- Oppdaterer KUN CHECK-constrainten på evidence_items.value_unit. Kjøres MANUELT. Ingen tilkobling.

alter table evidence_items drop constraint if exists evidence_items_value_unit_check;

alter table evidence_items add constraint evidence_items_value_unit_check check (
  value_unit in (
    'g','mg','µg','kcal','kJ',
    'g_protein','g_fat','g_carbohydrate','g_fiber','g_salt','g_sugar','g_saturated_fat',
    'kg_co2e','l_water','m2_land','g_so2e','g_po4e','l_water_scarcity',
    'wq_feeding','wq_environment','wq_health','wq_behaviour','wq_slaughter',
    'nok','unknown'
  )
);
