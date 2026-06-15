// Eksempeldata (v1) – delt kilde til sannhet for web-appen og dev-seeden.
//
// Pakken inneholder de håndlagde eksempeloppskriftene/-ingrediensene (alle `isExampleData: true`,
// aldri `published`) som web-appen viser i dag og som dev-seeden kan skrive til et Supabase
// dev/test-prosjekt (se `packages/repository/src/import/exampleRecipesSeed.ts`). Når ekte,
// kildebelagt innhold tar over, kan pakken fjernes i sin helhet.
//
// Kun validerte domeneobjekter fra `@etisk-mat/domain` – ingen lagring, ingen nettverkskall. Unntak:
// kildebelagte tettheter (`sourcedDensities`) bygges fra FAO/INFOODS-laget i `@etisk-mat/density`.

export {
  exampleIngredients,
  exampleIngredientAliases,
  aliasesFor,
  exampleIngredientIdToMatvaretabellenId,
} from "./ingredients";
export { exampleRecipes } from "./recipes";
export { sourcedDemoRecipe } from "./sourcedDemoRecipe";
export {
  exampleSourcedDensities,
  densityForIngredient,
  exampleDensityEvidence,
  exampleDensityAttributeProvenance,
} from "./sourcedDensities";
