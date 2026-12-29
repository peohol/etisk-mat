/** Kraft og buljong slik oppskriftene måler den: væsken, ikke terningen, pulveret eller konsentratet. */
const STOCK = /(?:kraft|buljong)(?:en)?(?![\p{L}])/iu;
const DRY_OR_CONCENTRATED = /terning|pulver|konsentr|pasta|pastøs|tørr|granulat|gelé|gele/iu;
/** Ord som slutter på «kraft» uten å være mat («bærekraft»). */
const NOT_STOCK = /bærekraft/iu;

/**
 * Er ingrediensen ferdig kraft eller buljong («grønnsakskraft»)? Da er butikkens terninger samme vare først når
 * de er løst opp, og prisen regnes av hvor mye kraft pakningen gir (#871).
 */
export function isReadyStock(canonicalName: string): boolean {
  return (
    STOCK.test(canonicalName) &&
    !DRY_OR_CONCENTRATED.test(canonicalName) &&
    !NOT_STOCK.test(canonicalName)
  );
}
