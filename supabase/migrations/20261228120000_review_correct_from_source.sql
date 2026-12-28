-- #881: handlingen `correct_from_source` retter notat, mengde og/eller steg der oppskriften avviker fra kilden.
--
-- Bare en utvidelse. Handlingen kan ikke lagres før både ny kode og denne migrasjonen er ute. Idempotent.
alter table review_resolutions drop constraint if exists review_resolutions_action_check;
alter table review_resolutions
  add constraint review_resolutions_action_check
  check (
    action in (
      'choose_match', 'enter_data', 'borrow_data', 'set_quantity',
      'set_edible_weight', 'correct_from_source', 'accept_unspecified',
      'add_ingredient', 'set_servings', 'incorporate_subrecipe', 'link_subrecipe', 'edit_steps',
      'remove', 'requeue', 'dismiss'
    )
  ) not valid;

alter table review_resolution_audit drop constraint if exists review_resolution_audit_action_check;
alter table review_resolution_audit
  add constraint review_resolution_audit_action_check
  check (
    action in (
      'choose_match', 'enter_data', 'borrow_data', 'set_quantity',
      'set_edible_weight', 'correct_from_source', 'accept_unspecified',
      'add_ingredient', 'set_servings', 'incorporate_subrecipe', 'link_subrecipe', 'edit_steps',
      'remove', 'requeue', 'dismiss'
    )
  ) not valid;
