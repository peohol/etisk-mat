-- #769, #787: agentene kan legge til en ingrediens kilden bruker, men som mangler på listen
-- (`add_ingredient`), med uavhengig kontroll.
--
-- Revisjonsloggen hadde fortsatt lista fra juni. Beslutninger med `accept_unspecified` og `set_servings`
-- ble derfor lagret uten rad i loggen (den skrives etter beste evne). Den får samme liste her.
--
-- Bare en utvidelse: gammel kode er upåvirket. Kan kjøres før eller etter utrullingen. Idempotent.
alter table review_resolutions drop constraint if exists review_resolutions_action_check;
alter table review_resolutions
  add constraint review_resolutions_action_check
  check (
    action in (
      'choose_match', 'enter_data', 'borrow_data', 'set_quantity', 'accept_unspecified',
      'add_ingredient', 'set_servings', 'incorporate_subrecipe', 'link_subrecipe', 'edit_steps',
      'remove', 'requeue', 'dismiss'
    )
  ) not valid;

alter table review_resolution_audit drop constraint if exists review_resolution_audit_action_check;
alter table review_resolution_audit
  add constraint review_resolution_audit_action_check
  check (
    action in (
      'choose_match', 'enter_data', 'borrow_data', 'set_quantity', 'accept_unspecified',
      'add_ingredient', 'set_servings', 'incorporate_subrecipe', 'link_subrecipe', 'edit_steps',
      'remove', 'requeue', 'dismiss'
    )
  ) not valid;
