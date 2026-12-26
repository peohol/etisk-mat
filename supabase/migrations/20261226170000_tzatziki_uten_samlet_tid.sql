-- Dataretting: tzatziki skal ikke vise en samlet tid kilden ikke oppgir (#689).
--
-- Oppskriften viste 250 minutter. Kilden oppgir bare at yoghurten renner av i cirka 3 timer og at retten
-- står kaldt i minst 1 time; begge tidene står i stegene og røres ikke. 250 var modellens eget tall.
-- Står feltet tomt, viser nettstedet ingen tid.
--
-- Bundet og idempotent: treffer bare den kjente verdien, så en tid noen har lagret senere, beholdes.
-- Finnes ikke raden (lokal database, CI), gjør migrasjonen ingenting. Kan kjøres før og etter utrulling.
update recipes
set total_time_minutes = null, updated_at = now()
where external_id = 'recipe-tzatziki'
  and total_time_minutes = 250;
