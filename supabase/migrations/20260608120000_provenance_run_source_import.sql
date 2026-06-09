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
--
-- NOT VALID: ved en full re-kjøring av migrasjonene i rekkefølge kan en SENERE migrasjon ha lagt til
-- nyere run_type-verdier (f.eks. 'guided_step_generation') som det finnes rader for. Denne (eldre,
-- smalere) CHECK-en ville ellers validert de eksisterende radene og feilet. NOT VALID hopper over
-- validering av eksisterende rader, men håndhever fortsatt nye innsettinger – så full re-kjøring
-- forblir idempotent uansett framtidige typer. Den nyeste run_type-migrasjonen bærer hele settet.

alter table provenance_runs drop constraint if exists provenance_runs_run_type_check;

alter table provenance_runs add constraint provenance_runs_run_type_check check (
  run_type in (
    'recipe_import','recipe_standardization','ingredient_extraction','evidence_review','scoring',
    'source_import'
  )
) not valid;
