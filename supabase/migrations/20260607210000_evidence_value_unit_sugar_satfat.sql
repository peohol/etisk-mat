-- Utvider EvidenceValueUnit med g_sugar og g_saturated_fat (speiler Zod-enumet i
-- packages/domain). Oppdaterer KUN CHECK-constrainten på evidence_items.value_unit – ingen
-- annen tabellendring. Kjøres MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet.
--
-- CHECK-er kan ikke endres «in place»; vi dropper den (auto-genererte navnet fra den inline
-- kolonne-CHECK-en i 20260607130000) og legger den til på nytt med de to nye enhetene. Drop +
-- add gjør migrasjonen idempotent (drop if exists fjerner før ny add).

-- NOT VALID (ADR 0139): hopper over re-validering av EKSISTERENDE rader ved full replay mot en
-- populert DB. Nye/oppdaterte rader håndheves fortsatt. Uten dette feilet replay her fordi senere
-- migrasjoner allerede hadde lagt inn rader med enheter som ikke var i denne mellomliggende lista
-- (samme idempotens-grunn som run_type-migrasjonene).

alter table evidence_items drop constraint if exists evidence_items_value_unit_check;

alter table evidence_items add constraint evidence_items_value_unit_check check (
  value_unit in (
    'g','mg','µg','kcal','kJ',
    'g_protein','g_fat','g_carbohydrate','g_fiber','g_salt','g_sugar','g_saturated_fat',
    'kg_co2e','l_water','m2_land','nok','unknown'
  )
) not valid;
