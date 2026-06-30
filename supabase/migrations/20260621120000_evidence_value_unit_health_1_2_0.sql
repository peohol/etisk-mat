-- Utvider EvidenceValueUnit for health@1.2.0 (ADR 0100): strukturert sukker-skille
-- (g_total_sugar, g_added_sugar) og en mikronæringsmodell (mg_*/µg_*). Speiler Zod-enumet i
-- packages/domain/src/evidence.ts. Tar samtidig inn g_per_ml (tetthet, ADR 0082/0083) som tidligere
-- ikke ble speilet i CHECK-en, slik at DB-enumet igjen er i synk med domenet. Oppdaterer KUN
-- CHECK-constrainten på evidence_items.value_unit. Kjøres MANUELT. Ingen tilkobling fra repoet.
--
-- Merk: Matvaretabellen-importen lagrer i dag g_total_sugar (+ legacy g_sugar). Tilsatt sukker og
-- mikronæringsstoffene er foreløpig ikke i test-snapshotet, men enhetene tas inn nå for manuell/utvidet
-- data og for å holde domene og DB i synk.

-- NOT VALID (ADR 0139): hopper over re-validering av EKSISTERENDE rader ved full replay mot en
-- populert DB. Nye/oppdaterte rader håndheves fortsatt. Uten dette feilet replay her fordi senere
-- migrasjoner allerede hadde lagt inn rader med enheter som ikke var i denne mellomliggende lista
-- (samme idempotens-grunn som run_type-migrasjonene).

alter table evidence_items drop constraint if exists evidence_items_value_unit_check;

alter table evidence_items add constraint evidence_items_value_unit_check check (
  value_unit in (
    'g','mg','µg','kcal','kJ',
    'g_protein','g_fat','g_carbohydrate','g_fiber','g_salt',
    'g_sugar','g_total_sugar','g_added_sugar','g_saturated_fat',
    'mg_iron','mg_zinc','mg_calcium','mg_magnesium','mg_potassium',
    'µg_folate','µg_b12','µg_vitamin_d','mg_vitamin_c','mg_vitamin_e','µg_vitamin_a_rae','µg_iodine','µg_selenium',
    'kg_co2e','l_water','m2_land','g_so2e','g_po4e','l_water_scarcity','ctue_ecotox','biodiversity_risk',
    'wq_feeding','wq_environment','wq_health','wq_behaviour','wq_slaughter',
    'nok','g_per_ml','unknown'
  )
) not valid;
