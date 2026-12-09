-- ADR 0121: utvid review_resolutions.action-CHECK med `link_subrecipe`.
--
-- Slice 5c (#323) la til handlingen `link_subrecipe` i domeneskjemaet (ReviewResolutionAction) + apply-
-- laget + admin-UI, men review_resolutions sin action-CHECK (fra 20260625120000) listet ikke den nye
-- verdien. Uten denne migrasjonen ville et forsøk på å lagre en `link_subrecipe`-beslutning feilet med
-- en CHECK-violation i Postgres. Vi dropper den eksisterende CHECK-en og legger den til igjen med
-- `link_subrecipe` med i lista. Idempotent (drop if exists + add med fast navn).

alter table review_resolutions drop constraint if exists review_resolutions_action_check;
alter table review_resolutions
  add constraint review_resolutions_action_check
  check (
    action in (
      'choose_match', 'enter_data', 'borrow_data', 'set_quantity', 'incorporate_subrecipe',
      'link_subrecipe', 'edit_steps', 'remove', 'requeue', 'dismiss'
    )
  ) not valid;
