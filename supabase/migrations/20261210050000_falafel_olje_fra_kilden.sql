-- Dataretting: oljen i falafel følger kildens mengde (½ cup), ikke et utregnet frityropptak.
--
-- Kilden (Wikibooks Cookbook:Falafel) oppgir «½ cup vegetable oil (sunflower or corn oil) for frying»
-- og steker ballene i en middels stekepanne. Standardiseringen mistet «½ cup» og kalte linjen
-- «til frityrsteking», så linjen ble uten mengde, og oljen ble regnet ut som opptak (ADR 0184 pkt. 11):
-- 173 g. Det er mer enn all oljen kilden bruker (½ US cup = 118,3 ml, ca. 109 g), så tallet kan ikke
-- stemme. Rettet mengde: 118 ml (½ × 236,59 ml), med notatet «til steking», så opptaksreglen (som krever
-- «frityr» i linjen) ikke lenger slår inn.
--
-- Bundet og idempotent: endrer BARE beslutningen når den fortsatt er nøyaktig 173 g (ellers har en
-- redaktør eller en ny kjøring tatt over), og skriver hendelsene i revisjonssporet bare når raden
-- faktisk endres. Migrate-workflowen kjører alle migrasjoner på nytt, og da gjør denne ingenting.
-- Finnes ikke raden (lokal database, CI), gjør den heller ingenting.

with old as (
  select *
  from review_resolutions
  where issue_id = 'issue-43137a5d-afb8-4cc8-ad9b-7db5b512c0c4-ill_defined_quantity-line9'
    and action = 'set_quantity'
    and structured_payload = '{"displayUnit": "g", "displayQuantity": 173}'::jsonb
),
updated as (
  update review_resolutions r
  set
    structured_payload = '{"displayUnit": "ml", "displayQuantity": 118, "note": "til steking (solsikke- eller maisolje)"}'::jsonb,
    reviewed_by = 'Rettet etter kilden (arbeidstråd, kontrollert i PR)',
    notes = 'Kilden oppgir ½ cup olje (solsikke- eller maisolje) til steking i en middels stekepanne, ikke frityr. ½ US cup = 118 ml. Det utregnede opptaket på 173 g var mer enn all oljen i oppskriften og er erstattet med kildens mengde. Oppskriften er pannestekt, ikke frityrstekt.',
    updated_at = now()
  from old
  where r.id = old.id
  returning r.*
),
undone as (
  insert into review_resolution_audit (
    id, issue_id, candidate_id, event, action, free_text, structured_payload, reviewed_by, notes,
    recorded_at
  )
  select
    gen_random_uuid(), old.issue_id, '43137a5d-afb8-4cc8-ad9b-7db5b512c0c4', 'undone', old.action,
    old.free_text, old.structured_payload, old.reviewed_by,
    'Erstattet: utregnet frityropptak overstiger kildens oljemengde (½ cup).', now()
  from old
  where exists (select 1 from updated)
)
insert into review_resolution_audit (
  id, issue_id, candidate_id, event, action, free_text, structured_payload, reviewed_by, notes,
  recorded_at
)
select
  gen_random_uuid(), updated.issue_id, '43137a5d-afb8-4cc8-ad9b-7db5b512c0c4', 'applied',
  updated.action, updated.free_text, updated.structured_payload, updated.reviewed_by, updated.notes,
  now() + interval '1 millisecond'
from updated;
