-- Dataretting: fremgangsmåten i redaktørendringen av gresk salat følger de nye reglene for steg (#959, ADR 20261229-st09).
--
-- De andre oppskriftene får nye steg av en vanlig kjøring. Gresk salat har en redaktørendring, som nettstedet legger oppå
-- oppskriften og kjøringer ikke rører, så den må rettes her. Teksten er skrevet og kontrollert mot kilden av Etisk mat
-- Kunnskap: ingen egne boller til løk, feta og krydder, og ingen forberedelsesdel.
--
-- Endrer BARE stegene og utstyrslista, som ellers hentes fra oppskriften og har de gamle bollene. Ingredienslinjene, og
-- dermed skårene, er uendret.
--
-- Bundet og idempotent: treffer bare den kjente versjonen av raden (lagret av 20261226060000). Har en redaktør lagret noe
-- nyere, røres det ikke. Migrate-workflowen kjører alle migrasjoner på nytt, og da gjør denne ingenting. Finnes ikke raden
-- (lokal database, CI), gjør den heller ingenting.
--
-- Historikken bevares: raden før endringen legges i revisjonssporet i samme setning, så den kan angres med «Angre siste
-- endring» på oppskriftssiden.

with forrige as (
  select o.recipe_id, o.ingredients, o.presentation
  from recipe_overrides o
  where o.recipe_id = 'recipe-gresk-salat'
    and o.updated_at = '2026-12-26T06:00:04.719935+00:00'::timestamptz
    and jsonb_array_length(o.presentation -> 'structuredSteps') = 7
    and o.presentation -> 'structuredSteps' -> 1 ->> 'id' = 's-utstyr'
  for update
),
rettet as (
  update recipe_overrides o
  set
    presentation = f.presentation || jsonb_build_object(
      'equipment', '["salatbolle", "kniv", "skjærefjøl", "dørslag", "målebeger", "måleskjeer"]'::jsonb,
      'structuredSteps', $steg$[
    {"id": "gather-ingredients", "order": 0, "kind": "gather_ingredients", "text": "Finn frem ingrediensene.", "ingredientRefs": [{"recipeIngredientPosition": 0, "displayQuantity": 200, "displayUnit": "g"}, {"recipeIngredientPosition": 1, "displayQuantity": 200, "displayUnit": "g"}, {"recipeIngredientPosition": 2, "displayQuantity": 0.5, "displayUnit": "stk"}, {"recipeIngredientPosition": 3, "displayQuantity": 75, "displayUnit": "ml"}, {"recipeIngredientPosition": 4, "displayQuantity": 75, "displayUnit": "ml"}, {"recipeIngredientPosition": 5, "displayQuantity": 0.5, "displayUnit": "ts"}, {"recipeIngredientPosition": 6, "displayQuantity": 0.5, "displayUnit": "ts"}], "equipment": [], "introducesContainers": [], "usesContainerIds": [], "dependsOn": []},
    {"id": "gather-equipment", "order": 1, "kind": "gather_equipment", "text": "Finn frem utstyret.", "ingredientRefs": [], "equipment": ["salatbolle", "kniv", "skjærefjøl", "dørslag", "målebeger", "måleskjeer"], "introducesContainers": [], "usesContainerIds": [], "dependsOn": []},
    {"id": "s-melon", "order": 2, "kind": "prep", "text": "Del vannmelonen i passe biter, og ha dem i en salatbolle.", "ingredientRefs": [{"recipeIngredientPosition": 0}], "equipment": ["salatbolle", "kniv", "skjærefjøl"], "introducesContainers": [], "usesContainerIds": [], "dependsOn": []},
    {"id": "s-lok", "order": 3, "kind": "prep", "text": "Skjær rødløken i tynne skiver, skyll dem i kaldt vann, og la dem renne av.", "ingredientRefs": [{"recipeIngredientPosition": 2}], "equipment": ["kniv", "skjærefjøl", "dørslag"], "introducesContainers": [], "usesContainerIds": [], "dependsOn": []},
    {"id": "s-bland", "order": 4, "kind": "combine", "text": "Ha løken i bollen, bryt fetaen i biter over med hendene, og vend forsiktig sammen.", "ingredientRefs": [{"recipeIngredientPosition": 2}, {"recipeIngredientPosition": 1}], "equipment": ["salatbolle"], "introducesContainers": [], "usesContainerIds": [], "dependsOn": ["s-melon", "s-lok"]},
    {"id": "s-server", "order": 5, "kind": "serve", "text": "Hell over olivenolje og balsamicoeddik, og dryss over havsalt og pepper rett før servering.", "ingredientRefs": [{"recipeIngredientPosition": 3}, {"recipeIngredientPosition": 4}, {"recipeIngredientPosition": 5}, {"recipeIngredientPosition": 6}], "equipment": ["målebeger", "måleskjeer"], "introducesContainers": [], "usesContainerIds": [], "dependsOn": ["s-bland"]}
  ]$steg$::jsonb
    ),
    updated_by = 'Ny fremgangsmåte etter ADR 20261229-st09 (arbeidstråd, kontrollert i PR)',
    updated_at = now()
  from forrige f
  where o.recipe_id = f.recipe_id
  returning
    o.recipe_id, o.ingredients, o.presentation, o.updated_by,
    f.ingredients as forrige_ingredients, f.presentation as forrige_presentation
)
insert into recipe_override_audit (
  id, recipe_id, event, ingredients, previous_ingredients, presentation, previous_presentation,
  updated_by, recorded_at
)
select
  gen_random_uuid(), recipe_id, 'applied', ingredients, forrige_ingredients, presentation,
  forrige_presentation, updated_by, now()
from rettet;
