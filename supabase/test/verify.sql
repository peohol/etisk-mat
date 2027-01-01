-- Verifiserer at migrasjonene faktisk produserte forventet skjema. Kjøres etter at ALLE
-- migrasjonene er kjørt (se run-migrations.sh). Med psql -v ON_ERROR_STOP=1 vil en RAISE
-- EXCEPTION her avbryte og feile CI-jobben med en tydelig melding.
--
-- Sjekker: (1) sentrale tabeller finnes, (2) RLS er aktivert på dem, (3) sentrale RPC-funksjoner
-- finnes, (4) service_role har EXECUTE, og (5) anon/authenticated har IKKE EXECUTE (revoke virker).

do $$
declare
  t text;
  fn text;
  v_value_unit_check text;
  v_run_type_check text;
  -- Tabeller som skal finnes og ha RLS aktivert.
  expected_tables text[] := array[
    'source_records', 'source_snapshots', 'evidence_items',
    'ingredients', 'ingredient_evidence', 'ingredient_aliases',
    'recipes', 'recipe_ingredients', 'recipe_steps',
    'provenance_runs', 'agent_steps', 'agent_outputs',
    'provenance_run_sources', 'provenance_run_evidence',
    'scores',
    'attribute_provenance', 'attribute_provenance_evidence', 'attribute_provenance_sources',
    'user_ratings', 'user_preferences', 'favorites', 'shopping_lists',
    'ingredient_review_decisions', 'recipe_review_decisions', 'review_resolutions',
    'review_resolution_audit', 'ingredient_substitutions', 'ingredient_data_borrows',
    'recipe_overrides', 'ingredient_welfare_sources', 'recipe_override_audit',
    'ingredient_gap_hints', 'ingredient_admin_evidence', 'entity_images',
    'recipe_submissions', 'recipe_admin_state',
    'agent_keys', 'agent_tasks', 'agent_task_events',
    'entity_image_candidates', 'agent_oauth_tokens',
    'user_agent_access', 'user_agent_connections', 'user_agent_tokens',
    'feature_switches', 'planned_dishes', 'preparations', 'recipe_snapshots',
    'shopping_purchases', 'shopping_items', 'recipe_menu_facts', 'recipe_visibility_audit'
  ];
  -- Server-only RPC-/hjelpefunksjoner (med signatur). Alle skal være revoket fra public og
  -- gitt til service_role.
  expected_functions text[] := array[
    'insert_ingredient_with_evidence(jsonb, uuid[])',
    'upsert_ingredient_with_evidence(jsonb, uuid[])',
    'insert_recipe_with_ingredients(jsonb, jsonb)',
    'upsert_recipe_with_ingredients(jsonb, jsonb)',
    'replace_recipe_steps(uuid, jsonb, uuid)',
    'replace_ingredient_substitutions(uuid, jsonb)',
    'add_ingredient_substitution(uuid, jsonb)',
    'upsert_ingredient_data_borrow(jsonb)',
    'delete_ingredient_data_borrow(text)',
    'upsert_ingredient_gap_hint(jsonb)',
    'delete_ingredient_gap_hint(text, text)',
    'replace_ingredient_admin_evidence(text, text, jsonb)',
    'upsert_entity_image(jsonb)',
    'delete_entity_image(text, text)',
    'upsert_ingredient_welfare_source(jsonb)',
    'delete_ingredient_welfare_source(text)',
    'upsert_recipe_override(jsonb)',
    'delete_recipe_override(text)',
    'insert_provenance_run(jsonb, jsonb, jsonb, uuid[], uuid[])',
    'upsert_provenance_run(jsonb, jsonb, jsonb, uuid[], uuid[])',
    'insert_attribute_provenance(jsonb, uuid[], uuid[])',
    'upsert_attribute_provenance(jsonb, uuid[], uuid[])',
    'jsonb_to_text_array(jsonb)',
    '_replace_provenance_children(uuid, jsonb, jsonb, uuid[], uuid[])',
    '_replace_attribute_provenance_children(uuid, uuid[], uuid[])',
    'agent_key_role(uuid)',
    'agent_log_event(uuid, uuid, text, text, jsonb)',
    'agent_enqueue_task(text, text, text, text, jsonb, integer, text)',
    'agent_claim_task(uuid, text[], integer, text[])',
    'agent_check_claim(agent_tasks, uuid, uuid)',
    'agent_heartbeat_task(uuid, uuid, uuid, integer)',
    'agent_release_task(uuid, uuid, uuid, text, text)',
    'agent_complete_task(uuid, uuid, uuid, jsonb)',
    'agent_cancel_subject_tasks(text, text, text, text, text)',
    'submit_image_candidate(jsonb, uuid)',
    'approve_image_candidate(uuid, text, text, text, text)',
    'reject_image_candidate(uuid, text, text)',
    'review_recipe_menu_facts(uuid, boolean, uuid, text, text)',
    'set_recipe_visibility(text, text, text, text, timestamptz)',
    'agent_oauth_issue(uuid, text, text, text)',
    'agent_oauth_exchange(text, text, text, text, text, text, text)',
    'agent_oauth_refresh(text, text, text, text)',
    'agent_key_for_access_token(text)',
    'user_agent_authenticate(text)',
    'user_agent_enabled()',
    'user_agent_exchange(text, text, text, text, text, text)',
    'user_agent_issue(user_agent_connections, text, text)',
    'user_agent_refresh(text, text, text, text)',
    'user_agent_require_enabled()'
  ];
begin
  -- (1) + (2) tabeller finnes og har RLS aktivert.
  foreach t in array expected_tables loop
    if to_regclass('public.' || t) is null then
      raise exception 'Mangler tabell: %', t;
    end if;
    if not (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass) then
      raise exception 'RLS er ikke aktivert på tabell: %', t;
    end if;
  end loop;

  -- (3) + (4) + (5) funksjoner finnes og har riktig EXECUTE-policy.
  foreach fn in array expected_functions loop
    if to_regprocedure(fn) is null then
      raise exception 'Mangler RPC-/hjelpefunksjon: %', fn;
    end if;
    if not has_function_privilege('service_role', to_regprocedure(fn)::oid, 'EXECUTE') then
      raise exception 'service_role mangler EXECUTE på: %', fn;
    end if;
    if has_function_privilege('anon', to_regprocedure(fn)::oid, 'EXECUTE') then
      raise exception 'anon har EXECUTE (skal være revoket) på: %', fn;
    end if;
    if has_function_privilege('authenticated', to_regprocedure(fn)::oid, 'EXECUTE') then
      raise exception 'authenticated har EXECUTE (skal være revoket) på: %', fn;
    end if;
  end loop;

  -- (6) evidence_items.value_unit CHECK må inkludere de nye næringsenhetene (speiler Zod-enum).
  select pg_get_constraintdef(oid) into v_value_unit_check
  from pg_constraint
  where conrelid = 'evidence_items'::regclass and conname = 'evidence_items_value_unit_check';
  if v_value_unit_check is null then
    raise exception 'Mangler CHECK evidence_items_value_unit_check';
  end if;
  if position('g_sugar' in v_value_unit_check) = 0
     or position('g_saturated_fat' in v_value_unit_check) = 0 then
    raise exception 'evidence_items.value_unit CHECK mangler g_sugar/g_saturated_fat';
  end if;
  if position('wq_feeding' in v_value_unit_check) = 0
     or position('wq_environment' in v_value_unit_check) = 0
     or position('wq_health' in v_value_unit_check) = 0
     or position('wq_behaviour' in v_value_unit_check) = 0
     or position('wq_slaughter' in v_value_unit_check) = 0 then
    raise exception 'evidence_items.value_unit CHECK mangler wq_*-velferdsenhetene (ADR 0034)';
  end if;
  if position('g_so2e' in v_value_unit_check) = 0
     or position('g_po4e' in v_value_unit_check) = 0 then
    raise exception 'evidence_items.value_unit CHECK mangler g_so2e/g_po4e (ADR 0039)';
  end if;
  if position('l_water_scarcity' in v_value_unit_check) = 0 then
    raise exception 'evidence_items.value_unit CHECK mangler l_water_scarcity (ADR 0040)';
  end if;
  if position('ctue_ecotox' in v_value_unit_check) = 0 then
    raise exception 'evidence_items.value_unit CHECK mangler ctue_ecotox (ADR 0042)';
  end if;
  if position('biodiversity_risk' in v_value_unit_check) = 0 then
    raise exception 'evidence_items.value_unit CHECK mangler biodiversity_risk (ADR 0044)';
  end if;

  -- (6b) dimension-CHECK-ene skal finnes og IKKE lenger tillate 'hedonism' (fjernet, ADR 0036)
  --       eller 'availability' (fjernet, ADR 0089).
  select pg_get_constraintdef(oid) into v_value_unit_check
  from pg_constraint
  where conrelid = 'evidence_items'::regclass and conname = 'evidence_items_dimension_check';
  if v_value_unit_check is null then
    raise exception 'Mangler CHECK evidence_items_dimension_check';
  end if;
  if position('hedonism' in v_value_unit_check) > 0 then
    raise exception 'evidence_items.dimension CHECK tillater fortsatt hedonism (ADR 0036)';
  end if;
  if position('availability' in v_value_unit_check) > 0 then
    raise exception 'evidence_items.dimension CHECK tillater fortsatt availability (ADR 0089)';
  end if;
  select pg_get_constraintdef(oid) into v_value_unit_check
  from pg_constraint
  where conrelid = 'scores'::regclass and conname = 'scores_dimension_check';
  if v_value_unit_check is null then
    raise exception 'Mangler CHECK scores_dimension_check';
  end if;
  if position('hedonism' in v_value_unit_check) > 0 then
    raise exception 'scores.dimension CHECK tillater fortsatt hedonism (ADR 0036)';
  end if;
  if position('availability' in v_value_unit_check) > 0 then
    raise exception 'scores.dimension CHECK tillater fortsatt availability (ADR 0089)';
  end if;

  -- (7) provenance_runs.run_type CHECK må inkludere den generelle 'source_import'-typen (speiler Zod-enum).
  select pg_get_constraintdef(oid) into v_run_type_check
  from pg_constraint
  where conrelid = 'provenance_runs'::regclass and conname = 'provenance_runs_run_type_check';
  if v_run_type_check is null then
    raise exception 'Mangler CHECK provenance_runs_run_type_check';
  end if;
  if position('source_import' in v_run_type_check) = 0 then
    raise exception 'provenance_runs.run_type CHECK mangler source_import';
  end if;
  if position('guided_step_generation' in v_run_type_check) = 0 then
    raise exception 'provenance_runs.run_type CHECK mangler guided_step_generation';
  end if;
  if position('explanation_generation' in v_run_type_check) = 0 then
    raise exception 'provenance_runs.run_type CHECK mangler explanation_generation';
  end if;
  if position('substitution_suggestion' in v_run_type_check) = 0 then
    raise exception 'provenance_runs.run_type CHECK mangler substitution_suggestion';
  end if;
  if position('image_generation' in v_run_type_check) = 0 then
    raise exception 'provenance_runs.run_type CHECK mangler image_generation (ADR 0150)';
  end if;

  -- (7b) ADR 0150: entity_images – KI-genererte bilder må være sporbare til en agent-kjøring.
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'entity_images'::regclass
      and conname = 'entity_images_ai_has_provenance'
  ) then
    raise exception 'entity_images mangler CHECK entity_images_ai_has_provenance (ADR 0150)';
  end if;

  -- (8) ADR 0029 + 0054: recipe_ingredients' mengdefelter skal være nullable, med samlet
  -- paringssjekk (recipe_ingredients_quantity_pairing erstattet canonical_pairing i ADR 0054),
  -- og section-kolonnen skal finnes.
  if (select attnotnull from pg_attribute
      where attrelid = 'recipe_ingredients'::regclass and attname = 'canonical_quantity') then
    raise exception 'recipe_ingredients.canonical_quantity skal være nullable (ADR 0029)';
  end if;
  if (select attnotnull from pg_attribute
      where attrelid = 'recipe_ingredients'::regclass and attname = 'canonical_unit') then
    raise exception 'recipe_ingredients.canonical_unit skal være nullable (ADR 0029)';
  end if;
  if (select attnotnull from pg_attribute
      where attrelid = 'recipe_ingredients'::regclass and attname = 'display_quantity') then
    raise exception 'recipe_ingredients.display_quantity skal være nullable (ADR 0054)';
  end if;
  if (select attnotnull from pg_attribute
      where attrelid = 'recipe_ingredients'::regclass and attname = 'display_unit') then
    raise exception 'recipe_ingredients.display_unit skal være nullable (ADR 0054)';
  end if;
  if not exists (select 1 from pg_attribute
      where attrelid = 'recipe_ingredients'::regclass and attname = 'section' and not attisdropped) then
    raise exception 'Mangler kolonnen recipe_ingredients.section (ADR 0054)';
  end if;
  if not exists (select 1 from pg_constraint
      where conrelid = 'recipe_ingredients'::regclass
        and conname = 'recipe_ingredients_quantity_pairing') then
    raise exception 'Mangler CHECK recipe_ingredients_quantity_pairing (ADR 0054)';
  end if;
  if not exists (select 1 from pg_constraint
      where conrelid = 'recipe_ingredients'::regclass
        and conname = 'recipe_ingredients_display_quantity_min_check') then
    raise exception 'Mangler CHECK recipe_ingredients_display_quantity_min_check (#616)';
  end if;
  if not exists (select 1 from pg_constraint
      where conrelid = 'recipes'::regclass and conname = 'recipes_servings_estimate_check') then
    raise exception 'Mangler CHECK recipes_servings_estimate_check (#674)';
  end if;
  if not exists (select 1 from pg_constraint
      where conrelid = 'recipes'::regclass and conname = 'recipes_servings_range_check') then
    raise exception 'Mangler CHECK recipes_servings_range_check (#674)';
  end if;
  -- ADR 0120: underoppskrift-referanse på en linje (nullable FK → recipes).
  if not exists (select 1 from pg_attribute
      where attrelid = 'recipe_ingredients'::regclass and attname = 'sub_recipe_id' and not attisdropped) then
    raise exception 'Mangler kolonnen recipe_ingredients.sub_recipe_id (ADR 0120)';
  end if;
  if not exists (select 1 from pg_constraint
      where conrelid = 'recipe_ingredients'::regclass
        and conname = 'recipe_ingredients_sub_recipe_id_fkey' and contype = 'f') then
    raise exception 'Mangler FK recipe_ingredients_sub_recipe_id_fkey → recipes (ADR 0120)';
  end if;

  -- (9) ADR 0043: user_ratings skal håndheve ÉN vurdering per (bruker, oppskrift).
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'user_ratings'::regclass and contype = 'u'
      and conkey @> (
        select array_agg(attnum) from pg_attribute
        where attrelid = 'user_ratings'::regclass and attname in ('user_id', 'recipe_id')
      )
  ) then
    raise exception 'Mangler UNIQUE(user_id, recipe_id) på user_ratings (ADR 0043)';
  end if;

  -- (10) ADR 0046: favorites skal håndheve ÉN favoritt per (bruker, type, subjekt).
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'favorites'::regclass and contype = 'u'
      and conkey @> (
        select array_agg(attnum) from pg_attribute
        where attrelid = 'favorites'::regclass and attname in ('user_id', 'kind', 'subject_id')
      )
  ) then
    raise exception 'Mangler UNIQUE(user_id, kind, subject_id) på favorites (ADR 0046)';
  end if;

  -- (11) ADR 0062: ingredient_review_decisions skal håndheve ÉN beslutning per ingrediens og at
  -- matched_ingredient_id følger avgjørelsen.
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'ingredient_review_decisions'::regclass and contype = 'u'
      and conkey @> (
        select array_agg(attnum) from pg_attribute
        where attrelid = 'ingredient_review_decisions'::regclass and attname in ('ingredient_id')
      )
  ) then
    raise exception 'Mangler UNIQUE(ingredient_id) på ingredient_review_decisions (ADR 0062)';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'ingredient_review_decisions'::regclass
      and conname = 'ingredient_review_decisions_match_pairing'
  ) then
    raise exception 'Mangler CHECK ingredient_review_decisions_match_pairing (ADR 0062)';
  end if;

  -- (12) ADR 0082: recipe_review_decisions skal håndheve ÉN beslutning per kandidat.
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'recipe_review_decisions'::regclass and contype = 'u'
      and conkey @> (
        select array_agg(attnum) from pg_attribute
        where attrelid = 'recipe_review_decisions'::regclass and attname in ('candidate_id')
      )
  ) then
    raise exception 'Mangler UNIQUE(candidate_id) på recipe_review_decisions (ADR 0082)';
  end if;

  -- (13) ADR 0102: review_resolutions skal håndheve ÉN resolusjon per issue.
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'review_resolutions'::regclass and contype = 'u'
      and conkey @> (
        select array_agg(attnum) from pg_attribute
        where attrelid = 'review_resolutions'::regclass and attname in ('issue_id')
      )
  ) then
    raise exception 'Mangler UNIQUE(issue_id) på review_resolutions (ADR 0102)';
  end if;

  -- (14) ADR 0122: review_resolution_audit er APPEND-ONLY – flere rader per issue skal være lov, så
  -- det skal IKKE finnes en unik/primærnøkkel over issue_id (motsatt av review_resolutions). `event`-
  -- CHECK-en skal finnes.
  if exists (
    select 1 from pg_constraint
    where conrelid = 'review_resolution_audit'::regclass and contype in ('u', 'p')
      and conkey @> (
        select array_agg(attnum) from pg_attribute
        where attrelid = 'review_resolution_audit'::regclass and attname in ('issue_id')
      )
  ) then
    raise exception 'review_resolution_audit skal være append-only (ingen unik over issue_id) (ADR 0122)';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'review_resolution_audit'::regclass
      and conname = 'review_resolution_audit_event_check'
  ) then
    raise exception 'Mangler CHECK review_resolution_audit_event_check (ADR 0122)';
  end if;

  -- (15) ADR 0124: ingredient_substitutions skal ha eksempel-ikke-publisert-CHECK-en. FK-en til
  -- recipes er BEVISST droppet (substitusjoner kobles til den VISTE/innbakte oppskriften, ikke en
  -- recipes-rad – se 20260628160000_ingredient_substitutions_decouple_recipe.sql).
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'ingredient_substitutions'::regclass
      and conname = 'ingredient_substitutions_example_not_published'
  ) then
    raise exception 'Mangler CHECK ingredient_substitutions_example_not_published (ADR 0124)';
  end if;
  if exists (
    select 1 from pg_constraint
    where conrelid = 'ingredient_substitutions'::regclass
      and conname = 'ingredient_substitutions_recipe_id_fkey' and contype = 'f'
  ) then
    raise exception 'ingredient_substitutions skal IKKE ha FK til recipes lenger (ADR 0124, #349-fiks)';
  end if;

  -- (16) ADR 0130: ingredient_data_borrows skal håndheve «minst én utlåner». FK til ingredients er
  -- BEVISST utelatt (låntaker kan være et pipeline-utkast; utlåner-eksistens håndheves app-side).
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'ingredient_data_borrows'::regclass
      and conname = 'ingredient_data_borrows_at_least_one_lender'
  ) then
    raise exception 'Mangler CHECK ingredient_data_borrows_at_least_one_lender (ADR 0130)';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'ingredient_data_borrows'::regclass
      and conname = 'ingredient_data_borrows_no_self_borrow'
  ) then
    raise exception 'Mangler CHECK ingredient_data_borrows_no_self_borrow (ADR 0130)';
  end if;

  -- (16a) #683: treffet (samme matvare / stedfortreder) skal finnes på lån og på gjeldende næringsrader.
  foreach t in array array['ingredient_data_borrows', 'ingredient_nutrition_snapshots', 'ingredient_nutrition_snapshots_current']
  loop
    if not exists (select 1 from pg_attribute
        where attrelid = t::regclass and attname = 'nutrition_match' and not attisdropped) then
      raise exception 'Mangler kolonnen %.nutrition_match (#683)', t;
    end if;
  end loop;

  -- (16b) ADR 0131-speil: ingredient_welfare_sources skal binde source_animal til WelfareSourceAnimal-
  -- vokabularet (oppdiktet/ikke-rubrikk-dekt dyr avvises). FK til ingredients er BEVISST utelatt
  -- (ingrediensen kan være et pipeline-utkast).
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'ingredient_welfare_sources'::regclass
      and conname = 'ingredient_welfare_sources_source_animal_vocab'
  ) then
    raise exception 'Mangler CHECK ingredient_welfare_sources_source_animal_vocab (ADR 0131-speil)';
  end if;

  -- (16c) ADR 0141: CHECK-en skal inkludere gris + slaktekylling (nye rubrikk-dekte kildedyr).
  if not (
    pg_get_constraintdef(
      (select oid from pg_constraint
       where conrelid = 'ingredient_welfare_sources'::regclass
         and conname = 'ingredient_welfare_sources_source_animal_vocab')
    ) like '%gris%'
    and pg_get_constraintdef(
      (select oid from pg_constraint
       where conrelid = 'ingredient_welfare_sources'::regclass
         and conname = 'ingredient_welfare_sources_source_animal_vocab')
    ) like '%slaktekylling%'
  ) then
    raise exception 'CHECK source_animal mangler gris/slaktekylling (ADR 0141)';
  end if;

  -- (16d) #760: CHECK-en skal inkludere storfe til kjøtt.
  if pg_get_constraintdef(
    (select oid from pg_constraint
     where conrelid = 'ingredient_welfare_sources'::regclass
       and conname = 'ingredient_welfare_sources_source_animal_vocab')
  ) not like '%storfe%' then
    raise exception 'CHECK source_animal mangler storfe (#760)';
  end if;

  -- (16e) #1013: CHECK-en skal inkludere villfanget fisk.
  if pg_get_constraintdef(
    (select oid from pg_constraint
     where conrelid = 'ingredient_welfare_sources'::regclass
       and conname = 'ingredient_welfare_sources_source_animal_vocab')
  ) not like '%villfisk%' then
    raise exception 'CHECK source_animal mangler villfisk (#1013)';
  end if;

  -- (17) ADR 0136: recipes/recipe_ingredients skal ha visningsfeltene (forutsetning for at web kan
  -- lese oppskrifter live fra databasen, steg 2 i ADR 0133).
  foreach t in array array['total_time_minutes', 'equipment', 'preparation_steps', 'cooking_steps', 'structured_steps']
  loop
    if not exists (select 1 from pg_attribute
        where attrelid = 'recipes'::regclass and attname = t and not attisdropped) then
      raise exception 'Mangler kolonnen recipes.% (ADR 0136)', t;
    end if;
  end loop;
  foreach t in array array['counted_unit', 'form', 'edible_fraction', 'edible_fraction_food_id', 'edible_fraction_ean', 'coating_role', 'line_details']
  loop
    if not exists (select 1 from pg_attribute
        where attrelid = 'recipe_ingredients'::regclass and attname = t and not attisdropped) then
      raise exception 'Mangler kolonnen recipe_ingredients.% (ADR 0136)', t;
    end if;
  end loop;

  -- (18) ADR 0132 slice 6: recipe_override_audit er APPEND-ONLY – flere rader per oppskrift skal være
  -- lov, så det skal IKKE finnes en unik/primærnøkkel over recipe_id. `event`-CHECK-en skal finnes.
  if exists (
    select 1 from pg_constraint
    where conrelid = 'recipe_override_audit'::regclass and contype in ('u', 'p')
      and conkey @> (
        select array_agg(attnum) from pg_attribute
        where attrelid = 'recipe_override_audit'::regclass and attname in ('recipe_id')
      )
  ) then
    raise exception 'recipe_override_audit skal være append-only (ingen unik over recipe_id) (ADR 0132)';
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'recipe_override_audit'::regclass
      and conname = 'recipe_override_audit_event_check'
  ) then
    raise exception 'Mangler CHECK recipe_override_audit_event_check (ADR 0132)';
  end if;

  raise notice 'Verifikasjon OK: % tabeller med RLS, % funksjoner med korrekt EXECUTE-policy.',
    array_length(expected_tables, 1), array_length(expected_functions, 1);
end $$;
