-- ADR 0184: utvid review_resolutions.action-CHECK med `accept_unspecified`.
--
-- PR #550 la til handlingen `accept_unspecified` («Godta uten mengde») i domeneskjemaet
-- (ReviewResolutionAction), agent-API-et og admin-UI-et, men CHECK-en på review_resolutions (sist satt i
-- 20260628120000) listet ikke den nye verdien. Da feilet hver godkjenning med en CHECK-violation
-- (kontrollørens approve ga internal_error). Samme mønster som link_subrecipe (ADR 0121). Idempotent.
alter table review_resolutions drop constraint if exists review_resolutions_action_check;
alter table review_resolutions
  add constraint review_resolutions_action_check
  check (
    action in (
      'choose_match', 'enter_data', 'borrow_data', 'set_quantity', 'accept_unspecified',
      'incorporate_subrecipe', 'link_subrecipe', 'edit_steps', 'remove', 'requeue', 'dismiss'
    )
  ) not valid;
