-- Utvider ProvenanceRunType med 'source_import' (speiler Zod-enumet i packages/domain). Oppdaterer
-- KUN CHECK-constrainten på provenance_runs.run_type – ingen annen tabellendring. Kjøres MANUELT
-- etter tidligere migrasjoner. Ingen tilkobling fra repoet.
--
-- 'source_import' er en GENERELL, kilde-agnostisk import-type (snapshot → entiteter). Kildespesifikk
-- kontekst (hvilken kilde, antall, hashes) ligger i notes/input_hash/output_hash, ikke i
-- typevokabularet.
--
-- CHECK-er kan ikke endres «in place»; vi dropper den (auto-genererte navnet fra den inline
-- kolonne-CHECK-en i 20260607170000) og legger den til på nytt med den nye typen. Drop + add gjør
-- migrasjonen idempotent (drop if exists fjerner før ny add).

alter table provenance_runs drop constraint if exists provenance_runs_run_type_check;

alter table provenance_runs add constraint provenance_runs_run_type_check check (
  run_type in (
    'recipe_import','recipe_standardization','ingredient_extraction','evidence_review','scoring',
    'source_import'
  )
);
