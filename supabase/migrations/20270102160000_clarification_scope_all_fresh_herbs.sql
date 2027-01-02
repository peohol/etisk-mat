-- #1176: svaret på 2ee2b97e («Skal ferske urter få klimatall fra «andre grønnsaker»?») er «Alle ferske urter
-- får klimatall fra «andre grønnsaker», merket som stedfortreder.» Virkeområdet navnga bare de fire urtene
-- som manglet tall da spørsmålet ble stilt. Her kommer de andre ferske urtene i ingredienslista med, så
-- virkeområdet følger svaret. Spørsmålet, svaret og tillatelsen er uendret.
--
-- Bare varer med næringsraden «rå» er med: timian (06.171), mynte (06.259) og rosmarin (06.168). Tørkede
-- urter følger fortsatt a76136bb. Det gjelder også «oregano» (06.163) og «estragon» (06.183), som er
-- tørket hos oss selv om navnet ikke sier det.
--
-- Bundet til id, status decided, valgt svar 0 og det opprinnelige virkeområdet (idempotent).
update agent_clarifications
set scope = jsonb_set(
      scope,
      '{ingredients}',
      '["basilikum", "koriander", "dill", "persille", "timian", "mynte", "rosmarin"]'::jsonb
    ),
    updated_at = now()
where id = '2ee2b97e-c680-48fd-8a75-e16299518a9b'
  and status = 'decided'
  and chosen_option = 0
  and scope -> 'ingredients' = '["basilikum", "koriander", "dill", "persille"]'::jsonb;
