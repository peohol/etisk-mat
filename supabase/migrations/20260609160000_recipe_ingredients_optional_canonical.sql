-- ADR 0029: valgfri kanonisk masse for telte (`stk`) oppskriftslinjer.
--
-- Telte råvarer uten meningsfull standardvekt («frø fra 3 kardemommekapsler») skal kunne lagres
-- uten kanonisk masse. Vi gjør derfor canonical_quantity/canonical_unit nullable, og legger til en
-- paringssjekk som speiler domeneinvarianten: mengde og enhet oppgis samlet (begge eller ingen).
--
-- De eksisterende CHECK-ene (canonical_quantity > 0, canonical_unit in ('g','ml')) beholdes – de er
-- tilfredsstilt for NULL (CHECK feiler kun når uttrykket er FALSE, ikke når det er UNKNOWN).
-- RPC-ene bygger radene fra jsonb (line->>'canonical_quantity' → NULL når nøkkelen mangler/er null),
-- så de trenger ingen endring. Idempotent: drop not null er en no-op hvis allerede nullable.

alter table recipe_ingredients alter column canonical_quantity drop not null;
alter table recipe_ingredients alter column canonical_unit drop not null;

-- Paringssjekk (defense-in-depth, speiler Zod-superRefine): mengde og enhet oppgis samlet (begge
-- eller ingen), OG kun `stk` får utelate kanonisk masse – deterministiske enheter (g/ml/ts/ss) MÅ ha
-- den. Uten display-unit-betingelsen kunne en RPC/direkte SQL-skriving lagre en g-linje uten masse
-- som domenet (RecipeIngredient) ville avvist (Codex P2 på #80).
alter table recipe_ingredients drop constraint if exists recipe_ingredients_canonical_pairing;
alter table recipe_ingredients
  add constraint recipe_ingredients_canonical_pairing
  check (
    ((canonical_quantity is null) = (canonical_unit is null))
    and (display_unit = 'stk' or canonical_quantity is not null)
  );
