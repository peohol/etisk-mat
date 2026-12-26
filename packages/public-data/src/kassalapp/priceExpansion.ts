// Prisgrunnlaget for én forespørsel (ADR 0177, pris): versjonerte prisrader fra databasen, med det
// committede Kassalapp-snapshotet som reserve, og gamle priser justert med SSB-indeksen. Samme «DB vinner per
// ingrediens, ellers seed»-mønster som kildedyr (`ingredient-welfare-source.ts`) og datalån. Ren modul uten
// database/nettverk, delt av nettsiden (`apps/web/src/lib/supabase/ingredient-price-snapshot.ts`) og
// pipelinen (`dbOverlay.ts`).
import {
  currentPriceSnapshots,
  type EvidenceItem,
  type IngredientCategory,
  type IngredientPriceSnapshot,
  type PriceObservation,
} from "@etisk-mat/domain";
import { applyPriceAge, type PriceAdjustment } from "./priceAdjustment";
import { KASSALAPP_PRICE_DENYLIST } from "./priceDenylist";
import { withItemForms } from "./priceItemForms";
import { buildKassalappPriceEvidenceFromSelection, kassalappPriceSelection } from "./priceList";

export interface PriceExpansion {
  /**
   * Prisen det skal regnes med per ingrediens (DB-versjon foran committet snapshot), med merket for om
   * varene er hele eller rensede. Gamle priser er justert med SSB-indeksen, og priser over tre år er utelatt.
   */
  observationByIngredientId: ReadonlyMap<string, PriceObservation>;
  /** Prisbeviset skåringen leser, bygd deterministisk fra observasjonen. */
  evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
  /** Ingrediensene der prisen ikke er en fersk butikkpris: justert, ikke justerbar eller for gammel. */
  adjustmentByIngredientId: ReadonlyMap<string, PriceAdjustment>;
  /** Butikkprisen slik den er lagret, også når den er justert eller for gammel til å brukes. */
  storedByIngredientId: ReadonlyMap<string, PriceObservation>;
  /** Hvilke DB-rader og justeringer som er med (for cache-nøkler). */
  signature: string;
}

export interface PriceExpansionOptions {
  /** Dagen prisene skal gjelde. Standard: nå. */
  now?: Date;
  /** Kategorien til ingredienser uten egen SSB-gruppe. */
  categoryOf?: (ingredientId: string) => IngredientCategory | undefined;
}

/** Justeringene som endrer prisene over tid, for cache-nøkkelen. */
function adjustmentKey(ingredientId: string, adjustment: PriceAdjustment): string {
  return adjustment.kind === "adjusted"
    ? `${ingredientId}@${adjustment.toMonth}`
    : `${ingredientId}:${adjustment.kind}`;
}

function build(
  stored: ReadonlyMap<string, PriceObservation>,
  source: string,
  { now = new Date(), categoryOf }: PriceExpansionOptions,
): PriceExpansion {
  const observations = new Map<string, PriceObservation>();
  const evidence = new Map<string, EvidenceItem[]>();
  const adjustments = new Map<string, PriceAdjustment>();
  for (const [ingredientId, price] of stored) {
    const { observation, adjustment } = applyPriceAge(price, now, categoryOf?.(ingredientId));
    if (adjustment) adjustments.set(ingredientId, adjustment);
    if (!observation) continue;
    observations.set(ingredientId, observation);
    evidence.set(ingredientId, [
      buildKassalappPriceEvidenceFromSelection(
        observation,
        adjustment?.kind === "adjusted" ? adjustment : undefined,
      ),
    ]);
  }
  const keys = [...adjustments].map(([id, adjustment]) => adjustmentKey(id, adjustment)).sort();
  return {
    observationByIngredientId: observations,
    evidenceByIngredientId: evidence,
    adjustmentByIngredientId: adjustments,
    storedByIngredientId: stored,
    signature: `${source}|${keys.join(",")}`,
  };
}

const seedPrices: ReadonlyMap<string, PriceObservation> = new Map(
  kassalappPriceSelection.map((row) => [row.ingredientId, withItemForms(row)] as const),
);

/** Bare det committede snapshotet (lokal utvikling, tester og når databasen mangler). */
export const SEED_PRICE_EXPANSION: PriceExpansion = build(seedPrices, "seed", {});

/**
 * Slår sammen gjeldende DB-rader med det committede snapshotet. DB-raden vinner for sin ingrediens, også når
 * den er for gammel: da mangler ingrediensen pris, og reserven tar ikke over. Tilbaketrukne rader teller
 * ikke. Prisdenylisten (vann o.l., ADR 0139) gjelder også DB-rader.
 */
export function expandPriceSnapshots(
  snapshots: readonly IngredientPriceSnapshot[],
  options: PriceExpansionOptions = {},
): PriceExpansion {
  const merged = new Map(seedPrices);
  const ids: string[] = [];
  for (const [ingredientId, snapshot] of currentPriceSnapshots(snapshots)) {
    if (KASSALAPP_PRICE_DENYLIST.has(ingredientId)) continue;
    merged.set(ingredientId, withItemForms(snapshot, snapshot));
    ids.push(snapshot.id);
  }
  return build(merged, ids.length > 0 ? `db:${ids.sort().join(",")}` : "seed", options);
}
