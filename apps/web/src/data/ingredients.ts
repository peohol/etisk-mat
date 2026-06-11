// Eksempelingrediensene bor i @etisk-mat/example-data (delt kilde til sannhet med dev-seeden,
// se packages/repository/src/import/exampleRecipesSeed.ts). Re-eksport for app-laget.
export {
  exampleIngredients as ingredients,
  exampleIngredientAliases as ingredientAliases,
  aliasesFor,
} from "@etisk-mat/example-data";
