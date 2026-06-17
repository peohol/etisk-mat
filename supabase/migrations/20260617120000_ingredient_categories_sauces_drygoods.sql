-- Utvider IngredientCategory med to nye kategorier (speiler Zod-enumet i packages/domain):
-- «sauser_smakstilsetninger» (Sauser, pastaer, smakstilsetninger og væsker) og
-- «tørrvarer_bakevarer» (Tørrvarer og bakevarer). Oppdaterer KUN CHECK-constrainten på
-- ingredients.category – ingen annen tabellendring. Kjøres MANUELT etter tidligere migrasjoner.
-- Ingen tilkobling fra repoet.
--
-- CHECK-er kan ikke endres «in place»; vi dropper den (auto-genererte navnet fra den inline
-- kolonne-CHECK-en i 20260607140000_ingredients.sql) og legger den til på nytt med de to nye
-- verdiene. Drop + add gjør migrasjonen idempotent (drop if exists fjerner før ny add).
-- Constrainten UTVIDES (eksisterende rader er fortsatt gyldige), så ingen NOT VALID-validering
-- av eksisterende data trengs.

alter table ingredients drop constraint if exists ingredients_category_check;

alter table ingredients add constraint ingredients_category_check check (
  category in (
    'korn','grønnsak','frukt','belgfrukt','nøtter_frø','meieri','kjøtt','fisk_skalldyr',
    'egg','fett_olje','krydder_urter','sauser_smakstilsetninger','tørrvarer_bakevarer','annet'
  )
);
