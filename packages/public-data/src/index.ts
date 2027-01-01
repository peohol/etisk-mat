// @etisk-mat/public-data – kontrollert innhenting fra norske offentlige åpne-data-API-er.
//
// To godkjente kilder (kilderegisteret, ADR 0051):
//   • SSB (src-ssb)            → `price`               – PxWebApi, NLOD/CC BY 4.0. ÅPEN, hentet live.
//   • Helsedirektoratet        → `scoring_methodology` – Innholdstjenesten, NLOD. Krever
//     (src-helsedir-kostrad)     abonnementsnøkkel (HELSEDIR_SUBSCRIPTION_KEY) – klart til bruk.
//
// Kjernefunksjonene (parsing/bygging/snapshot) gjør INGEN nettverkskall – API-ene treffes KUN av de
// kontrollerte skriptene (src/ssb/scripts/acquire.ts, src/helsedir/scripts/acquire.ts). Se ADR 0077
// og docs/runbooks/offentlig-data-innhenting.md.

export * from "./snapshotHash";

// SSB – prisindeksen gamle butikkpriser justeres med
export * from "./ssb/jsonStat";
export * from "./ssb/rawSchema";
export * from "./ssb/buildSnapshot";
export * from "./ssb/ingredientGroups";
export * from "./ssb/priceIndex";
export {
  buildPriceIndexQuery,
  fetchPriceIndex,
  type FetchKpiOptions,
  type FetchKpiResult,
} from "./ssb/api";
export { ssbPriceIndexSnapshot } from "./ssb/snapshot";

// Helsedirektoratet – scoring_methodology (nøkkel-gated)
export {
  fetchInnhold,
  readSubscriptionKey,
  MissingHelsedirKeyError,
  HELSEDIR_INNHOLD_BASE,
  HELSEDIR_KEY_ENV,
  type FetchInnholdOptions,
} from "./helsedir/api";
export * from "./helsedir/rawSchema";
export { HELSEDIR_CURATED_DOCUMENTS, type CuratedHelsedirDocument } from "./helsedir/curated";
export {
  buildHelsedirMethodologySnapshot,
  toHelsedirDocument,
  type BuildHelsedirSnapshotOptions,
  type RawHelsedirEntry,
} from "./helsedir/buildSnapshot";
export { helsedirMethodologySnapshot } from "./helsedir/snapshot";

// Kassalapp – pris (nøkkel-gated; faktisk butikkpris → NOK/kg-prisbevis)
export * from "./kassalapp/price";
export * from "./kassalapp/drainedFraction";
export * from "./kassalapp/liquidPacking";
export * from "./kassalapp/priceBand";
export * from "./kassalapp/priceFreshness";
export * from "./kassalapp/evidence";
export * from "./kassalapp/priceList";
export * from "./kassalapp/priceAdjustment";
export * from "./kassalapp/priceExpansion";
export * from "./kassalapp/priceItemForms";
export {
  runPriceAcquire,
  kassalappProductToObservation,
  type PriceAcquireOptions,
  type PriceAcquireResult,
  type PriceAcquireStatus,
} from "./kassalapp/acquireRunner";
export { KASSALAPP_PRICE_DENYLIST } from "./kassalapp/priceDenylist";
export { nonRepresentativeFlags } from "./kassalapp/representativeness";
export * from "./kassalapp/storeType";
export {
  KASSALAPP_INGREDIENT_MAP,
  type KassalappIngredientMapping,
} from "./kassalapp/ingredientMap";
export {
  searchProducts,
  searchProductPage,
  productById,
  productsByEan,
  currentPriceDate,
  currentPriceNok,
  readApiToken,
  MissingKassalappKeyError,
  KassalappRateLimitError,
  KassalappProduct,
  KASSALAPP_API_BASE,
  KASSALAPP_KEY_ENV,
  KASSALAPP_CATEGORY_MIN_LENGTH,
  type KassalappClientOptions,
  type KassalappSearchPage,
} from "./kassalapp/api";
