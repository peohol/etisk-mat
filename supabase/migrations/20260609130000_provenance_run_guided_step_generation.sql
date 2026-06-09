-- Utvider ProvenanceRunType med 'guided_step_generation' (speiler Zod-enumet i packages/domain).
-- Oppdaterer KUN CHECK-constrainten på provenance_runs.run_type – ingen annen tabellendring. Kjøres
-- MANUELT etter tidligere migrasjoner. Ingen tilkobling fra repoet. Se ADR 0027.
--
-- 'guided_step_generation' er kjøringen som lar en agent gjøre en oppskrift om til strukturerte
-- veiledede steg (RecipeStep[]). Confidence/status fra agent-konvolutten bæres av kjøringen/outputen.
--
-- CHECK-er kan ikke endres «in place»; vi dropper den og legger den til på nytt med den nye typen.
-- Drop + add gjør migrasjonen idempotent (drop if exists fjerner før ny add). NOT VALID (som i de
-- tidligere run_type-migrasjonene) holder full re-kjøring idempotent når enda nyere typer legges til
-- senere: validering av eksisterende rader hoppes over, men nye innsettinger håndheves.

alter table provenance_runs drop constraint if exists provenance_runs_run_type_check;

alter table provenance_runs add constraint provenance_runs_run_type_check check (
  run_type in (
    'recipe_import','recipe_standardization','ingredient_extraction','evidence_review','scoring',
    'source_import','guided_step_generation'
  )
) not valid;
