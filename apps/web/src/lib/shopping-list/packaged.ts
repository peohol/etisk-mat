// Hva en rett bruker av varene som selges i hele pakker eller stykker, så det som blir til overs, kan brukes i en annen rett.

import {
  usePackages,
  unitsNeeded,
  type IngredientPack,
  type IsoDate,
  type PackagedStock,
  type PackagesUsed,
  type PlannedDish,
} from "@etisk-mat/domain";
import type { ShoppingContribution } from "./aggregate";

export interface PackageChoices {
  /** Dager resten av varen kan brukes etter at den er åpnet. Utelatt når det er ukjent. */
  keepsDaysOf: (ingredientId: string) => number | undefined;
  /** Om brukeren bør sjekke datoen på resten av varen, fordi holdbarheten er usikker. */
  checkDateOf?: (ingredientId: string) => boolean;
  /** Varene brukeren har sagt at de har hjemme. Dem må ingen kjøpe. */
  pantry: ReadonlySet<string>;
}

/** Så langt tilbake ser vi etter pakker som kan stå åpne. */
export const OPENED_LOOKBACK_DAYS = 28;

export interface PackagedNeed {
  /** Antall pakker eller stykker, uavrundet. */
  amount: number;
  /** Prisen for én. Utelatt når den er ukjent. */
  nok?: number;
  /** Utelatt når varen kjøpes enkeltvis. */
  pack?: IngredientPack;
  /** Væsken i pakken helles av. */
  isDrained?: true;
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
      ...(need.isDrained ? { isDrained: true as const } : {}),
      shortfall: need.shortfall,
    });
  }
  return new Map([...needs].flatMap(([id, need]) => (need ? [[id, need] as const] : [])));
}

/** Behovet for varene vi vet hvor lenge holder seg, og som ikke er hjemme fra før. */
export const trackedNeeds = (
  contributions: readonly ShoppingContribution[],
  { keepsDaysOf, pantry }: PackageChoices,
): Map<string, PackagedNeed> =>
  new Map(
    [...packagedNeeds(contributions)].filter(
      ([id]) => keepsDaysOf(id) !== undefined && !pantry.has(id),
    ),
  );

/** Et måltid som er laget eller bestemt, og det det bruker. */
export interface DatedUse {
  date: IsoDate;
  /** Dager fra en felles startdag. */
  day: number;
  needs: ReadonlyMap<string, PackagedNeed>;
}

export const usesOf = (id: string, meals: readonly DatedUse[]) =>
  meals.flatMap(({ day, needs }) => {
    const need = needs.get(id);
    return need ? [{ day, amount: need.amount }] : [];
  });

/** Dagen retten åpnet pakkene sine. Null når den ikke gjorde det: rester, og retter som var planlagt, men ikke ble laget. */
export const openedOn = (
  { date, cooked, leftoversOf }: Pick<PlannedDish, "date" | "cooked" | "leftoversOf">,
  today: IsoDate,
): IsoDate | null =>
  leftoversOf !== null ? null : cooked ? cooked.on : date >= today ? date : null;

/** Det `meals` bruker av varen når det som er åpnet til `earlier` og fortsatt holder, brukes først. */
export function useAfter(
  id: string,
  meals: readonly DatedUse[],
  earlier: readonly DatedUse[],
  stock: PackagedStock,
): PackagesUsed & { rest: NonNullable<PackagesUsed["open"]> | null } {
  const { open } = usePackages(usesOf(id, earlier), stock);
  const uses = usesOf(id, meals);
  const rest = open && uses.some(({ day }) => day <= open.until) ? open : null;
  return {
    ...usePackages(uses, {
      ...stock,
      ...(rest ? { atHome: rest.amount, atHomeSince: rest.since } : {}),
    }),
    rest,
  };
}

/** Lageret av varen, målt i pakker. Holdbarheten må være kjent, ellers sier vi ingenting om resten. */
export const stockOf = (
  { shortfall }: Pick<PackagedNeed, "shortfall">,
  keepsDays: number,
): PackagedStock => ({ perPackage: 1, keepsDays, shortfall });
