-- Utvider ProvenanceRunType med 'gap_fill_suggestion' (speiler Zod-enumet i packages/domain).
-- Oppdaterer KUN CHECK-constrainten på provenance_runs.run_type – ingen annen tabellendring. Kjøres
-- mot DEV via GitHub Actions-workflowen (ingen tilkobling fra repoet). Se ADR 0147.
--
-- 'gap_fill_suggestion' er kjøringen som lar en agent VELGE oppslagsnøkkelen/kilden som skal fylle et
-- ingrediens-hull fra hint-køen (ingredient_gap_hints, Fase 5). Dette er ren tekst-tolkning: agenten
-- tolker admins hint til hvilken vare/hvilket kildedyr som skal slås opp. Selve tallet hentes
-- deterministisk fra den godkjente kilden (prinsipp 9) – agenten produserer aldri et faktatall.
--
-- CHECK-er kan ikke endres «in place»; vi dropper den og legger den til på nytt med den nye typen.
-- Drop + add gjør migrasjonen idempotent (drop if exists fjerner før ny add). NOT VALID (som i de
-- tidligere run_type-migrasjonene) holder full re-kjøring idempotent når enda nyere typer legges til
-- senere: validering av eksisterende rader hoppes over, men nye innsettinger håndheves.

alter table provenance_runs drop constraint if exists provenance_runs_run_type_check;

alter table provenance_runs add constraint provenance_runs_run_type_check check (
  run_type in (
    'recipe_import','recipe_standardization','ingredient_extraction','evidence_review','scoring',
    'source_import','guided_step_generation','explanation_generation','substitution_suggestion',
    'welfare_source_classification','gap_fill_suggestion'
  )
) not valid;
