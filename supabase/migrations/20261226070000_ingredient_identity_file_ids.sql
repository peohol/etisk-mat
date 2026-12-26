-- Én ingrediensidentitet (#608): eldre redaktørvalg og fyllinger som ble lagret på databasens UUID, flyttes
-- til den ene ingrediens-id-en (fil-id-en) alt annet bruker. Kjøres MOT DEV etter at koden er rullet ut
-- (koden leser begge, men skriver og sletter bare på fil-id-en).
--
-- Ingen innhold slettes: finnes det alt en rad på fil-id-en, er det den som gjelder, og UUID-raden blir
-- liggende uten virkning. Idempotent. Parene er kontrollert mot den deterministiske avbildningen i
-- `apps/web/src/data/ingredient-identity-migration.test.ts`.

create temporary table ingredient_identity_pairs (
  database_id text primary key,
  file_id     text not null unique
);

insert into ingredient_identity_pairs (database_id, file_id) values
  ('3a0b732b-1674-5081-a685-478af3a05138', 'ing-mvt-mais'),
  ('62edfdfb-4757-553c-b5cd-a6eef44dc2c1', 'ing-vineddik'),
  ('6828aa71-57b3-5e14-8da7-47ee7132b8de', 'ing-mvt-pitabrod'),
  ('d40a47c2-cc49-531c-bada-e5c5c8d1aff9', 'ing-mvt-kidneybonner'),
  ('d76ab366-6477-56fb-a377-42d78ce7a69b', 'ing-mvt-soyasaus'),
  ('f80dcf68-dbf7-5f76-898f-d56bd45ed8d2', 'ing-mvt-tofu'),
  ('e13bf2bf-0389-59dd-9087-9a8fa7669b6f', 'ing-bonnespirer'),
  ('464477d1-2551-5e7b-a86b-074da48abe02', 'ing-mvt-spisskummen'),
  ('57d8d0cd-a6a4-59cb-8ec0-a59168f966d7', 'ing-mvt-laurbaerblad'),
  ('bec89123-8854-57b1-8c43-7e77933e33f3', 'ing-mvt-korianderfro'),
  ('064f7062-bd23-5337-a029-a3ff77010e88', 'ing-mvt-agurk'),
  ('0a114c6f-373b-5526-a646-e5ee8678784a', 'ing-mvt-kikerter'),
  ('0f38edb2-2072-5ea6-9a33-188eaa54c132', 'ing-pak-choi'),
  ('1395d672-0b84-534b-b41c-19ec19fcef24', 'ing-mvt-dill'),
  ('2359f676-2a5b-5685-b7f8-c17530f497bb', 'ing-kokt-ris'),
  ('312cc692-ee34-58b5-99dd-a118969e95cd', 'ing-mvt-balsamicoeddik'),
  ('317d5fb3-46fc-5f11-92ea-9afaeedbeb4f', 'ing-mvt-cheddar'),
  ('54e9ec2d-dfd1-5775-a3cb-bb0685fa1f2d', 'ing-mozzarella'),
  ('5709b0c0-9695-5258-8b9b-1ebf87e4520e', 'ing-stekt-tofu'),
  ('6dd20c68-a1a6-5517-a520-3c1c09e5b3af', 'ing-mvt-vannmelon'),
  ('795d4e75-7a8f-5fe9-a380-42986e525e18', 'ing-mvt-feta'),
  ('8471cc96-1112-51ee-99ae-65e768c3d1b7', 'ing-mvt-solsikkeolje'),
  ('9bd3b0fa-bf0e-503a-aff3-d2db04bd4ea6', 'ing-yoghurt'),
  ('adfa3b4c-4451-5cbf-a5e2-84fd5e4fd3b5', 'ing-mvt-squash'),
  ('b4e2d551-c972-5ea3-afbc-57b65303cc9d', 'ing-mvt-paprika-gronn'),
  ('c6bfd293-c45f-515e-b60b-b5c8fb47657c', 'ing-chili'),
  ('eb8cae8a-26d2-5b4e-9e04-6c7514e2bb06', 'ing-mvt-havsalt'),
  ('fafb1c65-7704-50f2-a053-84ddadfc907d', 'ing-mvt-erter');

update ingredient_display_overrides t
set ingredient_id = p.file_id
from ingredient_identity_pairs p
where t.ingredient_id = p.database_id
  and not exists (select 1 from ingredient_display_overrides o where o.ingredient_id = p.file_id);

update ingredient_category_placements t
set ingredient_id = p.file_id
from ingredient_identity_pairs p
where t.ingredient_id = p.database_id
  and not exists (select 1 from ingredient_category_placements o where o.ingredient_id = p.file_id);

update entity_images t
set entity_id = p.file_id
from ingredient_identity_pairs p
where t.entity_type = 'ingredient'
  and t.entity_id = p.database_id
  and not exists (
    select 1 from entity_images o where o.entity_type = 'ingredient' and o.entity_id = p.file_id
  );

-- Bevis-id-en inneholder ingrediens-id-en, så en ny fylling erstatter raden i stedet for å legge seg ved siden av.
update ingredient_admin_evidence t
set id = replace(t.id, p.database_id, p.file_id),
    subject_id = p.file_id,
    evidence = t.evidence
      || jsonb_build_object('id', replace(t.id, p.database_id, p.file_id), 'subjectId', p.file_id)
from ingredient_identity_pairs p
where t.subject_id = p.database_id
  and not exists (
    select 1 from ingredient_admin_evidence o
    where o.subject_id = p.file_id and o.dimension = t.dimension
  );

-- Egg er en egen matvaregruppe (allergen, dyrevelferd). Redaktøren dro egg til «Meieri og egg», som er en
-- gruppering i oversikten: den beholdes som plassering, ikke som en retting av kategorien til meieri.
insert into ingredient_category_placements (ingredient_id, food_category_id)
select o.ingredient_id, c.id
from ingredient_display_overrides o
join food_categories c on c.semantic_key = o.category
where o.ingredient_id = 'ing-mvt-egg' and o.category = 'meieri'
on conflict (ingredient_id) do nothing;

update ingredient_display_overrides
set category = null
where ingredient_id = 'ing-mvt-egg' and category = 'meieri' and display_name is not null;

delete from ingredient_display_overrides
where ingredient_id = 'ing-mvt-egg' and category = 'meieri' and display_name is null;

drop table ingredient_identity_pairs;
