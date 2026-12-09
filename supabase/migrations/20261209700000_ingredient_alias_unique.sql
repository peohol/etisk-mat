-- Nye ingredienser via agentkøen (ADR 0180, adminavvikling trinn B).
--
-- Når kontrolløren godkjenner «legg til som alias», skriver agent-API-et et alias på en eksisterende
-- ingrediens. Et navn skal bare kunne peke på én ingrediens, ellers er dedup ikke entydig. Koden sjekker
-- dette før lagring; indeksen under er sperren i databasen når to godkjenninger skjer samtidig.
-- Tabellen var tom da indeksen ble innført (2026-12-09), så ingen eksisterende rader bryter den.

create unique index if not exists ingredient_aliases_alias_locale_key
  on ingredient_aliases (lower(alias), locale);
