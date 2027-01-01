// Kuratert + auto-hentet Matvaretabellen-nærings­korpus (godkjent kilde KUN for nutrition).
//
// Modulen bygger en lokal, kontrollert snapshot om til validerte domeneobjekter. Korpuset er IKKE
// en fullimport: matvarene er håndplukket (INGREDIENT_SELECTION) eller hentet av
// datainnhentingsagenten (ACQUIRED_SELECTION, ADR 0073), og det vokser etter hvert som
// oppskriftsimporten trenger flere ingredienser (ADR 0058). Modulens kjernefunksjoner gjør INGEN
// nettverkskall – API-et treffes KUN av de kontrollerte skriptene som lager/utvider snapshoten
// (scripts/buildSnapshot.ts offline, scripts/acquire.ts live; se docs/source-policy/reviews/
// matvaretabellen.md og ADR 0073).

export * from "./rawSchema";
export * from "./nutrientMapping";
export * from "./sourceInfo";
export { vitaminAReOf } from "./vitaminARe";
export * from "./nutritionTable";
export * from "./mapFood";
export * from "./snapshotHash";
export * from "./provenance";
export * from "./matchFood";
export * from "./resolveMassFacts";
export * from "./reserveWeights";
export * from "./ingredientDataBorrows";
export * from "./nutritionLenders";
export * from "./acquireFood";
export * from "./foodNutrients";
export * from "./acquireRunner";
export * from "./dbSnapshot";
export * from "./fasitIngredientBasis";
export * from "./ediblePart";
export * from "./animalShare";
export * from "./caloriesTable";
export * from "./cookedForm";
export * from "./mealSides";
export * from "./portionCheck";
export { USDA_SOURCE_RECORD_ID, USDA_TABLE, USDA_TITLE } from "./usda/usdaTable";
export { acquireUsdaSnapshot, usdaCandidates, type UsdaCandidate } from "./usda/usdaDataset";
export { parseIngredientName } from "./ingredientNameParser";
export { fetchFoodsCatalogue, fetchSourceCodes, ApiFood, type FetchCatalogueOptions } from "./api";
export {
  corpusFoodNames,
  corpusServingPortions,
  matvaretabellenTestSnapshot,
  matvaretabellenImport,
} from "./snapshot";
