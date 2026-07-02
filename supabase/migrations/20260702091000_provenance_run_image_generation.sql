-- ADR 0150: ny run-type `image_generation` – agent-generering av et bilde for en oppskrift/
-- ingrediens via bildemodell (f.eks. OpenAI gpt-image-1). Bildet publiseres ALDRI direkte;
-- admin godkjenner før det vises. Speiler tidligere run-type-utvidelser (idempotent:
-- drop + add `not valid` – håndhever nye inserts uten å re-validere eksisterende rader).

alter table provenance_runs drop constraint if exists provenance_runs_run_type_check;

alter table provenance_runs add constraint provenance_runs_run_type_check check (
  run_type in (
    'recipe_import',
    'recipe_standardization',
    'ingredient_extraction',
    'evidence_review',
    'scoring',
    'source_import',
    'guided_step_generation',
    'explanation_generation',
    'substitution_suggestion',
    'welfare_source_classification',
    'gap_fill_suggestion',
    'image_generation'
  )
) not valid;
