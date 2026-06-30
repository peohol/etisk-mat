-- Utvider EvidenceValueUnit med g_so2e (forsuring) og g_po4e (eutrofiering), per kg (speiler Zod-enumet
-- i packages/domain; se ADR 0039). Disse tenner delskåren «eutrofiering og forsuring» i
-- environment@1.0.0. Oppdaterer KUN CHECK-constrainten på evidence_items.value_unit – ingen annen
-- tabellendring. Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.
--
-- Samme drop + add-mønster som tidligere (idempotent).

-- NOT VALID (ADR 0139): hopper over re-validering av EKSISTERENDE rader ved full replay mot en
-- populert DB. Nye/oppdaterte rader håndheves fortsatt. Uten dette feilet replay her fordi senere
-- migrasjoner allerede hadde lagt inn rader med enheter som ikke var i denne mellomliggende lista
-- (samme idempotens-grunn som run_type-migrasjonene).

alter table evidence_items drop constraint if exists evidence_items_value_unit_check;

alter table evidence_items add constraint evidence_items_value_unit_check check (
  value_unit in (
    'g','mg','µg','kcal','kJ',
    'g_protein','g_fat','g_carbohydrate','g_fiber','g_salt','g_sugar','g_saturated_fat',
    'kg_co2e','l_water','m2_land','g_so2e','g_po4e',
    'wq_feeding','wq_environment','wq_health','wq_behaviour','wq_slaughter',
    'nok','unknown'
  )
) not valid;
