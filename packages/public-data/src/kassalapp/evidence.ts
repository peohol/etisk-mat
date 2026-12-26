import { EvidenceItem } from "@etisk-mat/domain";
import { currentPriceNok, type KassalappProduct } from "./api";
import { SSB_GROUP_MAPPING_VERSION } from "../ssb/ingredientGroups";
import { SSB_ATTRIBUTION } from "../ssb/rawSchema";
import type { PricePerKgOk, ResolvedPackageWeight } from "./price";
import type { AdjustedPrice } from "./priceAdjustment";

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

/**
 * Confidence for en gammel pris justert med SSB-indeksen. Lavere enn en fersk pris, fordi indeksen gjelder en
 * hel varegruppe og ikke varen selv («svakt» i rubrikken, docs/scoring/principles.md).
 */
export const ADJUSTED_PRICE_CONFIDENCE = 0.35;

/** Avrunding til to desimaler for et ryddig, men sporbart pristall. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Normaliserte felter for ett prisbevis (kilde-uavhengig: fra live-produkt eller committet snapshot). */
export interface KassalappPriceEvidenceCoreInput {
  ingredientId: string;
  /** Pris per kilo i NOK (avrundes til to desimaler). */
  nokPerKg: number;
  /** Produktnavnet (for claim/sporbarhet). */
  productName: string;
  /** Butikk (for claim), om kjent. */
  storeName?: string | null;
  /** Strekkode (for claim), om kjent. */
  ean?: string | null;
  /** Pakkestørrelse + enhet (for claim/notes). */
  packageWeight: number;
  packageUnit: string;
  /** Pakkeprisen i NOK (for claim), om kjent. */
  sourcePrice?: number | null;
  /** Hva omregningen bygde på. */
  basis: PricePerKgOk["basis"];
  /** Produkt-URL (for kildelenke), om kjent. */
  url?: string | null;
  /** Hentetidspunkt (ISO). */
  retrievedAt: string;
  /** Overstyr confidence (default 0.5). */
  confidence?: number;
  /** Satt når `nokPerKg` er en gammel butikkpris justert med SSB-indeksen. */
  adjustment?: AdjustedPrice;
}

/**
 * Felles kjerne: bygger og validerer et `price`-`EvidenceItem` (NOK/kg) fra normaliserte felter.
 * Brukes både av live-byggeren (`buildKassalappPriceEvidence`) og snapshot-byggeren (`priceList.ts`).
 */
export function buildKassalappPriceEvidenceCore(
  input: KassalappPriceEvidenceCoreInput,
): EvidenceItem {
  const nokPerKg = round2(input.nokPerKg);
  const storeName = input.storeName ?? "ukjent butikk";
  const pkg = `${input.packageWeight} ${input.packageUnit}`;
  const eanNote = input.ean ? `, EAN ${input.ean}` : "";
  const details = `(${storeName}; ${pkg} til ${input.sourcePrice ?? "?"} kr${eanNote})`;
  const { adjustment } = input;

  return EvidenceItem.parse({
    id: `ev-kassalapp-price-${input.ingredientId}`,
    subjectType: "ingredient",
    subjectId: input.ingredientId,
    claim: adjustment
      ? `Anslått pris for «${input.productName}»: ${nokPerKg} kr/kg, regnet fra butikkprisen ${adjustment.storeNokPerKg} kr/kg ${adjustment.priceDate.slice(0, 10)} ${details}.`
      : `Veiledende butikkpris for «${input.productName}»: ${nokPerKg} kr/kg ${details}.`,
    dimension: "price",
    value: nokPerKg,
    valueUnit: "nok",
    valueBasis: "per_kg",
    source: {
      id: `srcm-kassalapp-${input.ingredientId}`,
      sourceRecordId: KASSALAPP_SOURCE_RECORD_ID,
      sourceType: "database",
      title: KASSALAPP_TITLE,
      // Tom streng (f.eks. fra REMA) er ingen adresse; fall tilbake til Kassalapp.
      url: input.url?.trim() || "https://kassal.app",
      retrievedAt: input.retrievedAt,
      retrievalMethod: "api",
      reliabilityTier: "medium",
      license: KASSALAPP_LICENSE,
    },
    confidence:
      input.confidence ??
      (adjustment ? ADJUSTED_PRICE_CONFIDENCE : DEFAULT_KASSALAPP_PRICE_CONFIDENCE),
    retrievedAt: input.retrievedAt,
    notes: [
      `Omregnet til kr/kg fra ${pkg} (${input.basis}). ${KASSALAPP_ATTRIBUTION}.`,
      ...(adjustment
        ? [
            `Justert for prisutviklingen i «${adjustment.groupLabel}» (${adjustment.groupCode}) fra ${adjustment.fromMonth} til ${adjustment.toMonth}. Kilde: ${SSB_ATTRIBUTION}, konsumprisindeksen (gruppekobling ${SSB_GROUP_MAPPING_VERSION}).`,
          ]
        : []),
    ].join(" "),
  });
}

export interface BuildKassalappPriceEvidenceInput {
  ingredientId: string;
  product: KassalappProduct;
  /** Resultatet av productPricePerKg/productToPricePerKg (må være ok). */
  price: PricePerKgOk & { package?: ResolvedPackageWeight };
  /** Hentetidspunkt (ISO). */
  retrievedAt: string;
  /** Overstyr confidence (default 0.5). */
  confidence?: number;
}

/**
 * Bygger og validerer et `price`-EvidenceItem (NOK/kg) for en ingrediens fra et live Kassalapp-produkt.
 * Kaster bare hvis domeneskjemaet avviser – kallere bør sende et `ok`-prisresultat.
 */
export function buildKassalappPriceEvidence(input: BuildKassalappPriceEvidenceInput): EvidenceItem {
  const { ingredientId, product, price, retrievedAt } = input;
  // Pakningen prisen faktisk ble delt på (avrent vekt for varer i lake), ellers feltene eller kg.
  const pkg = price.package
    ? { weight: price.package.weight, unit: price.package.unit }
    : product.weight !== undefined && product.weight !== null && product.weight_unit
      ? { weight: product.weight, unit: product.weight_unit }
      : { weight: round2(price.packageKg), unit: "kg" };

  return buildKassalappPriceEvidenceCore({
    ingredientId,
    nokPerKg: price.nokPerKg,
    productName: product.name,
    storeName: product.store?.name,
    ean: product.ean,
    packageWeight: pkg.weight,
    packageUnit: pkg.unit,
    sourcePrice: currentPriceNok(product),
    basis: price.basis,
    url: product.url,
    retrievedAt,
    confidence: input.confidence,
  });
}
