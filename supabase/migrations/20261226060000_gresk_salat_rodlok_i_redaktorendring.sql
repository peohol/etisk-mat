-- Dataretting: redaktørendringen av gresk salat skal bruke rødløk, som kilden og oppskriften (#649).
--
-- Kilden sier «1/2 rødløk». 05.07.2026 fantes ikke rødløk som ingrediens, så redaktørendringen som ble
-- lagret den dagen, har «løk» (ing-mvt-lok). 06.07.2026 ble rødløk egen ingrediens etter repo-eiers
-- beslutning (ADR 0169, PR #496), og oppskriften ble rettet, men redaktørendringen ble ikke med.
-- Nettstedet legger den oppå oppskriften og viser derfor fortsatt løk.
--
-- Endrer BARE ingredienslinje 3 og ordet «løk» i de fire stegtekstene som nevner ingrediensen. Mengde,
-- form, de andre stegene og navn på utstyr og boller («liten bolle til løk») er som redaktøren skrev dem.
--
-- Bundet og idempotent: treffer bare den kjente versjonen av raden (lagringstidspunktet, løk på linje 3 og
-- de fire tekstene ordrett). Har en redaktør lagret noe nyere, røres det ikke. Migrate-workflowen kjører
-- alle migrasjoner på nytt, og da gjør denne ingenting. Finnes ikke raden (lokal database, CI), gjør den
-- heller ingenting.
--
-- Historikken bevares: raden før endringen legges i revisjonssporet i samme setning. Den kan derfor angres
-- med «Angre siste endring» på oppskriftssiden, som gjenoppretter redaktørens versjon ordrett.

with tekster (gammel, ny) as (
  values
    (
      'Finn frem alt du trenger: vannmelon, feta, løk, olivenolje, balsamicoeddik, havsalt og pepper.',
      'Finn frem alt du trenger: vannmelon, feta, rødløk, olivenolje, balsamicoeddik, havsalt og pepper.'
    ),
    (
      'Finn frem utstyret: en stor salatbolle, en liten bolle til løken, en liten bolle til fetaen, et dørslag, et målebeger til dressingen, en liten skål til krydderet, kniv og skjærefjøl.',
      'Finn frem utstyret: en stor salatbolle, en liten bolle til rødløken, en liten bolle til fetaen, et dørslag, et målebeger til dressingen, en liten skål til krydderet, kniv og skjærefjøl.'
    ),
    (
      'Skjær løken i tynne skiver. Skyll skivene i kaldt vann i dørslaget og ha dem i en liten bolle.',
      'Skjær rødløken i tynne skiver. Skyll skivene i kaldt vann i dørslaget og ha dem i en liten bolle.'
    ),
    (
      'Rett før servering: ha løk og feta i salatbollen sammen med vannmelonen. Hell over olivenolje og vend ingrediensene forsiktig.',
      'Rett før servering: ha rødløk og feta i salatbollen sammen med vannmelonen. Hell over olivenolje og vend ingrediensene forsiktig.'
    )
),
forrige as (
  select o.recipe_id, o.ingredients, o.presentation
  from recipe_overrides o
  where o.recipe_id = 'recipe-gresk-salat'
    and o.updated_at = '2026-07-05T11:34:41.052419+00:00'::timestamptz
    and o.ingredients -> 2 ->> 'ingredientId' = 'ing-mvt-lok'
    and (
      select count(*)
      from jsonb_array_elements(o.presentation -> 'structuredSteps') as steg
      join tekster t on t.gammel = steg ->> 'text'
    ) = 4
  for update
),
rettet as (
  update recipe_overrides o
  set
    ingredients = jsonb_set(f.ingredients, '{2,ingredientId}', '"ing-rodlok"'),
    presentation = jsonb_set(
      f.presentation,
      '{structuredSteps}',
      (
        select jsonb_agg(
          case
            when t.ny is null then s.steg
            else jsonb_set(s.steg, '{text}', to_jsonb(t.ny))
          end
          order by s.nr
        )
        from jsonb_array_elements(f.presentation -> 'structuredSteps') with ordinality as s (steg, nr)
        left join tekster t on t.gammel = s.steg ->> 'text'
      )
    ),
    updated_by = 'Rettet til rødløk etter ADR 0169 (arbeidstråd, kontrollert i PR)',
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
