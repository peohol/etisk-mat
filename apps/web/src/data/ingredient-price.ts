// Pris per ingrediens (kr/kg) for ingrediens­sidene. Hovedkilden er Kassalapp-prisen (versjonert DB-rad,
// ellers committet snapshot, ADR 0177); for ingredienser Kassalapp ikke dekker faller vi tilbake til admin-innlagt pris
// (enter_data, ADR 0113) – samme union-/fallback-mønster som miljø/velferd på ingredienssiden
// (`ingredient-impact.ts`), så et manuelt fylt prishull faktisk vises. Faktatall med «Sist sjekket»-
// dato og kildeattribusjon – ingen skår. Selve kr/porsjon-estimatet for oppskrifter bygges av
// estimateRecipePricePerServing (recipe-data.ts) fra de samme prisbevisene.
import { ediblePrice, type EvidenceItem, type PriceObservation } from "@etisk-mat/domain";
import type { SourceLike } from "@etisk-mat/ui";
import { loadPipelineReference } from "@/data/published-recipes";
import {
  SEED_PRICE_EXPANSION,
  SSB_ATTRIBUTION,
  SSB_LICENSE,
  SSB_SOURCE_RECORD_ID,
  type PriceAdjustment,
  type PriceExpansion,
} from "@etisk-mat/public-data";

/** Kildemerket for prisindeksen, som vises der en gammel pris er justert. */
export const SSB_PRICE_INDEX_SOURCE: SourceLike = {
  id: SSB_SOURCE_RECORD_ID,
  title: SSB_ATTRIBUTION,
  sourceType: "database",
  notes: SSB_LICENSE,
  approvalStatus: "approved",
  allowedForDimensions: ["price"],
};

export interface IngredientPriceView {
  /** Hovedtall: representativ hverdagspris (kr/kg). */
  nokPerKg: number;
  /** Nedre «typisk» kr/kg (kun når et bånd finnes). */
  nokPerKgLow?: number;
  /** Øvre «typisk» kr/kg. */
  nokPerKgHigh?: number;
  /** Antall sammenlignbare varer båndet bygger på. */
  bandSampleSize?: number;
  /** Produktet hovedtallet bygger på (Kassalapp) eller kildetittelen (admin-innlagt), for proveniens. */
  productName: string;
  store?: string;
  /** ISO-tidsstempel for når prisen ble hentet («Sist sjekket»). */
  retrievedAt: string;
  /** Når kilden sist så prisen i butikken, når det er kjent. */
  priceDate?: string;
  /** Satt når prisen ikke er en fersk butikkpris: anslått med SSBs prisindeks, eller ikke justerbar. */
  adjustment?: PriceAdjustment;
  /** Hvor mange butikker prisen er valgt blant, når det er kjent. */
  storeCount?: number;
  /**
   * Kildemerke for proveniens. Utelatt ⇒ Kassalapp (det committede snapshotet, som er standard­kilden
   * for kilopris). Satt for admin-innlagte priser, så de ikke feilattribueres til Kassalapp.
   */
  source?: SourceLike;
  /** Kassalapp-observasjonen bak prisen. Mangler for admin-innlagte priser. */
  observation?: PriceObservation;
}

/** Hvordan oppskriftene bruker kiloprisen når noe av varen ikke spises (issue #645). */
export type IngredientEdiblePrice =
  | { kind: "corrected"; ediblePercent: number; nokPerKg: number }
  /** Andelen eller merket på varen mangler, så prisen brukes som den er. */
  | { kind: "unknown" };

/** Null når hele varen spises, eller når prisen alt gjelder spiselig vekt. */
export function ingredientEdiblePrice(
  view: IngredientPriceView,
  edibleFraction: number | undefined,
): IngredientEdiblePrice | null {
  const edible = ediblePrice(
    view.observation ?? { nokPerKg: view.nokPerKg, basis: "weight" },
    edibleFraction,
  );
  if (edible.gap) return { kind: "unknown" };
  if (edible.nokPerKg === view.nokPerKg || edibleFraction === undefined) return null;
  return {
    kind: "corrected",
    ediblePercent: Math.round(edibleFraction * 100),
    nokPerKg: edible.nokPerKg,
  };
}

function viewFromObservation(
  row: PriceObservation,
  adjustment: PriceAdjustment | undefined,
): IngredientPriceView {
  return {
    nokPerKg: row.nokPerKg,
    // Er varene i spennet av ulik type, kan rekkefølgen på butikkprisene være en annen (`ediblePrice`).
    ...(row.nokPerKgLow !== undefined && row.nokPerKgHigh !== undefined
      ? {
          nokPerKgLow: Math.min(row.nokPerKgLow, row.nokPerKg, row.nokPerKgHigh),
          nokPerKgHigh: Math.max(row.nokPerKgLow, row.nokPerKg, row.nokPerKgHigh),
        }
      : {}),
    bandSampleSize: row.bandSampleSize,
    productName: row.productName,
    store: row.store ?? undefined,
    retrievedAt: row.retrievedAt,
    priceDate: row.sourcePriceDate ?? undefined,
    storeCount: row.sourceStoreCount,
    observation: row,
    adjustment,
  };
}

/**
 * Ren kjerne: utled en kr/kg-prisvisning fra admin-innlagte prisbevis (enter_data). Bruker det første
 * ingrediens-prisbeviset i NOK (per_kg eller per_100g, samme vokabular som `findPricePerGram` i
 * scoringen) og bevarer kilden for korrekt attribusjon. Returnerer `null` når ingen brukbar prisrad
 * finnes. Ingen database/nettverk.
 */
export function priceViewFromEvidence(
  evidence: readonly EvidenceItem[],
): IngredientPriceView | null {
  for (const ev of evidence) {
    if (ev.subjectType !== "ingredient") continue;
    if (ev.dimension !== "price") continue;
    if (ev.valueUnit !== "nok") continue;
    if (ev.value === undefined) continue;
    const value = Math.max(0, ev.value);
    const toKg = (n: number): number => (ev.valueBasis === "per_100g" ? n * 10 : n); // per_kg uendret; per_100g → per_kg
    let nokPerKg: number | undefined;
    if (ev.valueBasis === "per_kg") nokPerKg = value;
    else if (ev.valueBasis === "per_100g") nokPerKg = value * 10;
    if (nokPerKg === undefined) continue;
    // «Typisk spenn» (ADR 0080) når beviset bærer det (f.eks. gap-fyll-pris fra Kassalapp) – vises da
    // som spenn på ingredienssiden, samme som det committede snapshotet, i stedet for bare ett tall.
    const hasBand = ev.valueLow !== undefined && ev.valueHigh !== undefined;
    return {
      nokPerKg,
      ...(hasBand ? { nokPerKgLow: toKg(ev.valueLow!), nokPerKgHigh: toKg(ev.valueHigh!) } : {}),
      ...(hasBand && ev.valueSampleSize !== undefined
        ? { bandSampleSize: ev.valueSampleSize }
        : {}),
      productName: ev.source.title,
      retrievedAt: ev.source.retrievedAt,
      // Admin-innlagt kilde har bare `source.id`/`title` (ennå ingen kilderegister-rad), jf. impact-
      // stien – bevar den for attribusjon i stedet for å vise Kassalapp-merket.
      source: { id: ev.source.id, title: ev.source.title, approvalStatus: "approved" },
    };
  }
  return null;
}

/**
 * Admin-innlagte prisbevis (enter_data, ADR 0113) per ingrediens-id, fra det bundlede pipeline-
 * datasettet. Bygges én gang ved modul-last (samme mønster som `ingredient-impact.ts`).
 */
const adminPriceEvidenceByIngredientId = (() => {
  const map = new Map<string, EvidenceItem[]>();
  for (const ev of loadPipelineReference().adminEvidence) {
    if (ev.subjectType !== "ingredient" || ev.subjectId === undefined) continue;
    if (ev.dimension !== "price") continue;
    const list = map.get(ev.subjectId) ?? [];
    list.push(ev);
    map.set(ev.subjectId, list);
  }
  return map;
})();

/**
 * Pris for én ingrediens. Foretrekker Kassalapp-prisen (DB-versjon, ellers committet snapshot) (rikere: bånd, produkt,
 * butikk); faller tilbake til admin-innlagt pris (enter_data) for ingredienser Kassalapp ikke dekker.
 * Returnerer `null` når vi verken har Kassalapp- eller admin-pris for ingrediensen.
 */
export function ingredientPriceView(
  ingredientId: string,
  // LIVE admin-godkjente prisbevis (ADR 0113/0147), lest fra Supabase per forespørsel. Union-es inn
  // etter det committede bundlet, så en godkjent pris i admin-flaten vises UMIDDELBART (uten deploy).
  // Default tom liste – statiske stier/tester upåvirket.
  liveAdminEvidence: readonly EvidenceItem[] = [],
  // Prisgrunnlaget (ADR 0177): gjeldende DB-prisrad foran det committede snapshotet. Default = bare
  // snapshotet (statiske stier/tester).
  prices: PriceExpansion = SEED_PRICE_EXPANSION,
): IngredientPriceView | null {
  const observation = prices.observationByIngredientId.get(ingredientId);
  if (observation) {
    return viewFromObservation(observation, prices.adjustmentByIngredientId.get(ingredientId));
  }
  return priceViewFromEvidence([
    ...(adminPriceEvidenceByIngredientId.get(ingredientId) ?? []),
    ...liveAdminEvidence.filter((ev) => ev.dimension === "price" && ev.subjectId === ingredientId),
  ]);
}
