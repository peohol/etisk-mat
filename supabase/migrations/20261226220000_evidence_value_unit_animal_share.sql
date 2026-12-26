-- Tar inn `animal_calorie_share` i CHECK-en på evidence_items.value_unit, så databasen følger
-- EvidenceValueUnit i packages/domain/src/evidence.ts (#756, ADR 20261226-vn22). Andelen regnes av koden og
-- lagres ikke i databasen i dag. Bare en utvidelse: koden som kjører, påvirkes ikke.
-- NOT VALID (ADR 0139): eksisterende rader valideres ikke på nytt når alle migrasjonene kjøres igjen.

alter table evidence_items drop constraint if exists evidence_items_value_unit_check;

alter table evidence_items add constraint evidence_items_value_unit_check check (
  value_unit in (
    'g','mg','µg','kcal','kJ',
    'g_protein','g_fat','g_carbohydrate','g_fiber','g_salt',
    'g_sugar','g_total_sugar','g_added_sugar','g_saturated_fat',
    'mg_iron','mg_zinc','mg_calcium','mg_magnesium','mg_potassium',
    'µg_folate','µg_b12','µg_vitamin_d','mg_vitamin_c','mg_vitamin_e','µg_vitamin_a_rae','µg_iodine','µg_selenium',
    'kg_co2e','l_water','m2_land','g_so2e','g_po4e','l_water_scarcity','ctue_ecotox','biodiversity_risk',
    'wq_feeding','wq_environment','wq_health','wq_behaviour','wq_slaughter','animal_calorie_share',
    'nok','g_per_ml','unknown'
  )
) not valid;
