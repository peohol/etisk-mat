/**
 * Menyen som et regnestykke: hvilke retter som kan stå på hver plass, hva som må gå opp i hele perioden, og hva som er
 * bedre eller dårligere. Motoren kjenner verken databasen, brukeren eller ordene i kravene (se `plan.ts` for det).
 */

import type { PackagedStock } from "@etisk-mat/domain";

/** Det to middager kan ha til felles. Ukjent utelates, og gir da verken trekk eller fordel. */
export const TRAITS = ["mainIngredient", "dishType", "cuisine"] as const;
export type Trait = (typeof TRAITS)[number];
export type Traits = Partial<Record<Trait, readonly string[]>>;

/** En vare som må kjøpes i hele pakker, og hvor mye én porsjon bruker av den. */
export interface PackagedUse {
  item: string;
  perServing: number;
}

/** Mengden av en pakkevare til et helt måltid. */
export interface PackagedAmountOf {
  item: string;
  amount: number;
}

export interface PackagedItem extends PackagedStock {
  /** Prisen for en pakke. */
  nok: number;
}

export interface Dish {
  id: string;
  /** Hvor god retten er alene, fra 0 til 1 på en fast skala. Utelatt når det er ukjent. */
  value?: number;
  traits: Traits;
  uses?: readonly PackagedUse[];
}

/** En plass i menyen. */
export interface Slot {
  /** Dager fra periodens start. */
  day: number;
  servings: number;
  /** Det et bestemt måltid bruker i alt, når det ikke følger av retten og porsjonene. */
  uses?: readonly PackagedAmountOf[];
  /** Rettene som kan stå her, som plass i `dishes`. En låst rett er den eneste. */
  candidates: readonly number[];
}

/**
 * Hvor mange av plassene som skal ha en rett av et bestemt slag. Uten `cost` er det et krav. Ellers koster hver plass som
 * mangler eller er for mye.
 */
export interface Quota {
  /** Rettene det gjelder, som plass i `dishes`. */
  dishes: ReadonlySet<number>;
  /** Plassene det gjelder, som plass i `slots`. */
  slots: readonly number[];
  min?: number;
  max?: number;
  cost?: number;
}

/** Det som er laget før perioden. */
export interface PastMeal {
  daysBefore: number;
  dishId: string;
  traits: Traits;
}

export interface Weights {
  /** Hvor mye det betyr at retten er god alene. */
  value: number;
  /** Samme trekk to dager på rad. Avtar med avstanden i dager. */
  traits: Readonly<Record<Trait, number>>;
  /** Samme rett som før, innen perioden eller i historikken. Avtar saktere enn likhet. */
  repeat: number;
  /** Per krone i åpnede pakker som blir til overs. */
  wastePerNok: number;
}

/** Høyeste sum for noen av plassene. Uten `cost` er det et krav. Ellers koster det å gå over. */
export interface Budget {
  max: number;
  /** Prisen for én porsjon av hver rett, i rekkefølgen til `dishes`. */
  perServing: readonly number[];
  slots: readonly number[];
  cost?: number;
}

export interface MenuProblem {
  dishes: readonly Dish[];
  slots: readonly Slot[];
  quotas: readonly Quota[];
  /** Plasser som skal ha hver sin rett, for eksempel alle, eller bare mandagene. */
  noRepeats: readonly (readonly number[])[];
  budgets?: readonly Budget[];
  items?: ReadonlyMap<string, PackagedItem>;
  past?: readonly PastMeal[];
  weights: Weights;
}

/** Retten på hver plass, som plass i `dishes`. */
export type Menu = readonly number[];
