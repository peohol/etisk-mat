// Ingrediens-katalogen for app-laget = ingrediensene i de PUBLISERTE oppskriftene (ADR 0070/0071).
// Avledet fra pipeline-køen i `published-ingredients.ts`, slik at "Ingredienser"-modulen, søket og
// favoritt-laget alltid er i perfekt samsvar med oppskriftene (ingen testingredienser uten en
// publisert oppskrift). Eksempelingrediensene bor fortsatt i @etisk-mat/example-data (dev-seeden),
// men er ikke lenger en del av appens ingrediensvisning.
export { publishedIngredients as ingredients } from "@/data/published-ingredients";

// Alias-oppslaget kommer fortsatt fra eksempeldataene (de eneste synonymene vi har i v1). For
// katalog-ingredienser uten registrert alias returnerer `aliasesFor` en tom liste – helt greit.
export { exampleIngredientAliases as ingredientAliases, aliasesFor } from "@etisk-mat/example-data";
