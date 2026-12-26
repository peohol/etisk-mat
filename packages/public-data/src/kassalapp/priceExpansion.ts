// Prisgrunnlaget for én forespørsel (ADR 0177, pris): versjonerte prisrader fra databasen, med det
// committede Kassalapp-snapshotet som reserve. Samme «DB vinner per ingrediens, ellers seed»-mønster som
// kildedyr (`ingredient-welfare-source.ts`) og datalån. Ren modul uten database/nettverk, delt av
// nettsiden (`apps/web/src/lib/supabase/ingredient-price-snapshot.ts`) og pipelinen (`dbOverlay.ts`).
import {
  currentPriceSnapshots,
  type EvidenceItem,
  type IngredientPriceSnapshot,
  type PriceObservation,
} from "@etisk-mat/domain";
import { KASSALAPP_PRICE_DENYLIST } from "./priceDenylist";
import { withItemForms } from "./priceItemForms";
import { buildKassalappPriceEvidenceFromSelection, kassalappPriceSelection } from "./priceList";

export interface PriceExpansion {
  /**
   * Gjeldende prisobservasjon per ingrediens (DB-versjon foran committet snapshot), med merket for om
   * varene er hele eller rensede.
   */
  observationByIngredientId: ReadonlyMap<string, PriceObservation>;
  /** Prisbeviset skåringen leser, bygd deterministisk fra observasjonen. */
  evidenceByIngredientId: ReadonlyMap<string, EvidenceItem[]>;
  /** Hvilke DB-rader som er med (for cache-nøkler). «seed» når ingen. */
  signature: string;
}

function build(
  observations: ReadonlyMap<string, PriceObservation>,
  signature: string,
): PriceExpansion {
  const evidence = new Map<string, EvidenceItem[]>();
  for (const [ingredientId, observation] of observations) {
    evidence.set(ingredientId, [buildKassalappPriceEvidenceFromSelection(observation)]);
  }
  return { observationByIngredientId: observations, evidenceByIngredientId: evidence, signature };
}

/** Bare det committede snapshotet (lokal utvikling, tester og når databasen mangler). */
export const SEED_PRICE_EXPANSION: PriceExpansion = build(
  new Map(kassalappPriceSelection.map((row) => [row.ingredientId, withItemForms(row)] as const)),
  "seed",
);

/**
 * Slår sammen gjeldende DB-rader med det committede snapshotet. DB-raden vinner for sin ingrediens;
 * tilbaketrukne rader teller ikke. Prisdenylisten (vann o.l., ADR 0139) gjelder også DB-rader.
 */
export function expandPriceSnapshots(
  snapshots: readonly IngredientPriceSnapshot[],
): PriceExpansion {
  const current = currentPriceSnapshots(snapshots);
  if (current.size === 0) return SEED_PRICE_EXPANSION;
  const merged = new Map(SEED_PRICE_EXPANSION.observationByIngredientId);
  const ids: string[] = [];
  for (const [ingredientId, snapshot] of current) {
    if (KASSALAPP_PRICE_DENYLIST.has(ingredientId)) continue;
    merged.set(ingredientId, withItemForms(snapshot, snapshot));
    ids.push(snapshot.id);
  }
  if (ids.length === 0) return SEED_PRICE_EXPANSION;
  return build(merged, `db:${ids.sort().join(",")}`);
}
