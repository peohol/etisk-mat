import { EvidenceItem } from "@etisk-mat/domain";
import { currentPriceNok, type KassalappProduct } from "./api";
import type { PricePerKgOk } from "./price";

/**
 * Bygger et `price`-bevis (NOK per kg) for en ingrediens fra et Kassalapp-produkt + den rene
 * omregningen i `productToPricePerKg`. Beviset mates til prisformelen
 * (`estimateRecipePricePerServing`), som vekter etter masse og deler på porsjoner – ingen skår,
 * ingen «billig/dyr»-vurdering. Faktatallene gjengis uendret med attribusjon til Kassalapp.
 */

export const KASSALAPP_SOURCE_RECORD_ID = "src-kassalapp";
export const KASSALAPP_TITLE = "Kassalapp";
export const KASSALAPP_ATTRIBUTION = "Data fra Kassalapp (kassal.app)";
export const KASSALAPP_LICENSE =
  "Kassalapp API – gratis-tilgang tiltenkt hobby/ikke-kommersiell bruk, med kildeangivelse (Kassalapp). Kommersiell bruk krever betalt tilgang.";

/** Standard confidence for et Kassalapp-prisbevis: konkret, men butikk-/tidspunktspesifikt. */
export const DEFAULT_KASSALAPP_PRICE_CONFIDENCE = 0.5;

export interface BuildKassalappPriceEvidenceInput {
  ingredientId: string;
  product: KassalappProduct;
  /** Resultatet av productToPricePerKg (må være ok). */
  price: PricePerKgOk;
  /** Hentetidspunkt (ISO). */
  retrievedAt: string;
  /** Overstyr confidence (default 0.5). */
  confidence?: number;
}

/** Avrunding til to desimaler for et ryddig, men sporbart pristall. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Bygger og validerer et `price`-EvidenceItem (NOK/kg) for en ingrediens. Kaster bare hvis
 * domeneskjemaet avviser – kallere bør sende et `ok`-prisresultat.
 */
export function buildKassalappPriceEvidence(input: BuildKassalappPriceEvidenceInput): EvidenceItem {
  const { ingredientId, product, price, retrievedAt } = input;
  const nokPerKg = round2(price.nokPerKg);
  const storeName = product.store?.name ?? "ukjent butikk";
  const pkg =
    product.weight !== undefined && product.weight !== null && product.weight_unit
      ? `${product.weight} ${product.weight_unit}`
      : "ukjent pakkestørrelse";
  const eanNote = product.ean ? `, EAN ${product.ean}` : "";

  return EvidenceItem.parse({
    id: `ev-kassalapp-price-${ingredientId}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: `Veiledende butikkpris for «${product.name}»: ${nokPerKg} kr/kg (${storeName}; ${pkg} til ${currentPriceNok(product) ?? "?"} kr${eanNote}).`,
    dimension: "price",
    value: nokPerKg,
    valueUnit: "nok",
    valueBasis: "per_kg",
    source: {
      id: `srcm-kassalapp-${ingredientId}`,
      sourceRecordId: KASSALAPP_SOURCE_RECORD_ID,
      sourceType: "database",
      title: KASSALAPP_TITLE,
      url: product.url ?? "https://kassal.app",
      retrievedAt,
      retrievalMethod: "api",
      reliabilityTier: "medium",
      license: KASSALAPP_LICENSE,
    },
    confidence: input.confidence ?? DEFAULT_KASSALAPP_PRICE_CONFIDENCE,
    retrievedAt,
    notes: `Omregnet til kr/kg fra ${pkg} (${price.basis}); pakkestørrelse ${price.packageKg} kg. ${KASSALAPP_ATTRIBUTION}.`,
  });
}
