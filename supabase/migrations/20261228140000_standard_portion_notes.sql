-- #770: brødet i gazpacho og falafel er én standardporsjon per person (ADR 0184 pkt. 8). Kilden oppgir ingen
-- mengde, så leseren skal se «ca.» og hvorfor. Nye linjer får notatet av koden (`standardPortionNote`); dette
-- retter de to linjene som alt er publisert, slik de står i filene.
--
-- Bare notatet endres, ikke mengden. Linjen treffes bare når den fortsatt er som før. Idempotent, og uten
-- virkning i en tom database.
update recipe_ingredients
set note = 'anslått mengde (kilden oppgir ingen), én vanlig porsjon per person'
where recipe_id = '6cd9bfed-68c2-5f9d-af5c-6b2c84e1f900' -- recipe-gazpacho
  and position = 15
  and display_quantity = 160
  and display_unit = 'g'
  and note is null;

update recipe_ingredients
set note = 'anslått mengde (kilden oppgir ingen), én vanlig porsjon per person; til servering'
where recipe_id = '4a687ef2-2901-5dcd-a3fc-ad79f950f9be' -- recipe-falafel
  and position = 10
  and display_quantity = 450
  and display_unit = 'g'
  and note = 'til servering';
