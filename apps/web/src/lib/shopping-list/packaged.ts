// Hva en rett bruker av varene som selges i hele pakker eller stykker, så det som blir til overs, kan brukes i en annen rett.

import { unitsNeeded, type IngredientPack, type PackagedStock } from "@etisk-mat/domain";
import type { ShoppingContribution } from "./aggregate";

export interface PackagedNeed {
  /** Antall pakker eller stykker, uavrundet. */
  amount: number;
  /** Prisen for én. Utelatt når den er ukjent. */
  nok?: number;
  /** Utelatt når varen kjøpes enkeltvis. */
  pack?: IngredientPack;
  shortfall: number;
}

/** Behovet per vare. En vare der en av linjene ikke kan regnes i pakker, er ikke med. */
export function packagedNeeds(
  contributions: readonly ShoppingContribution[],
): Map<string, PackagedNeed> {
  const needs = new Map<string, PackagedNeed | null>();
  for (const { ingredientId, need, estimate, priceCentralNok } of contributions) {
    if (estimate === "calculation") continue;
    const units = need && unitsNeeded(need);
    const known = needs.get(ingredientId);
    if (!units || !(units.count > 0) || known === null) {
      needs.set(ingredientId, null);
      continue;
    }
    const nok = priceCentralNok === undefined ? undefined : priceCentralNok / units.count;
    needs.set(ingredientId, {
      amount: (known?.amount ?? 0) + units.count,
      ...((known?.nok ?? nok) === undefined ? {} : { nok: known?.nok ?? nok }),
      ...(units.pack ? { pack: units.pack } : {}),
      shortfall: need.shortfall,
    });
  }
  return new Map([...needs].flatMap(([id, need]) => (need ? [[id, need] as const] : [])));
}

/** Lageret av varen, målt i pakker. Holdbarheten må være kjent, ellers sier vi ingenting om resten. */
export const stockOf = (
  { shortfall }: Pick<PackagedNeed, "shortfall">,
  keepsDays: number,
): PackagedStock => ({ perPackage: 1, keepsDays, shortfall });
