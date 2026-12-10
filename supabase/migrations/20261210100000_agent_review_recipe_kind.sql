-- Agentkontroll av oppskrifter som venter på vurdering (ADR 0187, adminavvikling trinn D).
-- Ny oppgavetype `review_recipe`: en kunnskapsagent vurderer om en oppskrift som står til vurdering
-- (eller er holdt tilbake) skal forkastes. Forslaget kontrolleres som før i en quality_check-oppgave.
--
-- `not valid` fordi migrate-workflowen kjører alle migrasjoner på nytt: constrainten sjekkes for nye
-- rader, men eksisterende rader valideres ikke på nytt ved en ny kjøring (lærdom fra #555).
alter table agent_tasks drop constraint if exists agent_tasks_kind_check;
alter table agent_tasks add constraint agent_tasks_kind_check check (
  kind in (
    'fill_gap',
    'review_ingredient',
    'resolve_recipe_issue',
    'import_recipe',
    'quality_check',
    'review_recipe'
  )
) not valid;
