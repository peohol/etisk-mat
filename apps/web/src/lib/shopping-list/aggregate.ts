// Ren, testbar aggregering for «Min handleliste» (ADR 0086). Tar de manglende ingrediensene fra
// alle planlagte retter (allerede utvidet til ett bidrag per (rett, ingrediens)) og:
//   1. summerer massen (gram) per ingrediens på tvers av retter,
//   2. regner et prisanslag per ingrediens fra kiloprisen (samme spenn som ingrediensens kilopris-kort),
//   3. grupperer radene på kategori (domene-rekkefølge) og sorterer alfabetisk innen kategori,
//   4. summerer et samlet prisanslag.
//
// Fordi lista bygges på nytt fra de gjenværende rettenes bidrag hver gang, blir «fjern bare den
// slettede rettens fraksjon» et rent biprodukt: kalleren utelater simpelthen den slettede retten.

import type { IngredientCategory } from "@etisk-mat/domain";

/** Ett bidrag fra én planlagt rett til handlelista: en manglende ingrediens + dens masse (gram). */
export interface ShoppingContribution {
  ingredientId: string;
  /** Masse i gram for denne retten. Udefinert for ingredienser med uspesifisert mengde (ADR 0054). */
  grams?: number;
}

/** Navn/kategori/kilopris (kr/kg-bånd) for en ingrediens, til visning og prisanslag. */
export interface ShoppingIngredientMeta {
  name: string;
  category: IngredientCategory;
  /** Representativ kilopris (kr/kg). Udefinert når vi ikke har et prisbevis for ingrediensen. */
  nokPerKg?: number;
  nokPerKgLow?: number;
  nokPerKgHigh?: number;
}

/** Én rad på handlelista (én ingrediens, summert på tvers av planlagte retter). */
export interface ShoppingItem {
  ingredientId: string;
  name: string;
  category: IngredientCategory;
  /** Summert masse (gram), eller udefinert når alle bidrag var uspesifiserte. */
  grams?: number;
  /** Prisanslag for den summerte mengden (kr) – hovedtall + typisk spenn. Udefinert uten pris/masse. */
  priceCentralNok?: number;
  priceLowNok?: number;
  priceHighNok?: number;
  checked: boolean;
}

export interface ShoppingGroup {
  category: IngredientCategory;
  label: string;
  items: ShoppingItem[];
}

export interface ShoppingListView {
  groups: ShoppingGroup[];
  itemCount: number;
  /** Antall rader brukeren har huket av som handlet. */
  checkedCount: number;
  /** Samlet prisanslag (kr) over rader med pris – hovedtall + spenn. */
  totalCentralNok: number;
  totalLowNok: number;
  totalHighNok: number;
  /** True hvis minst én rad hadde et pris-bånd (ellers er low == high == hovedtall). */
  hasBand: boolean;
  /** True hvis minst én listet ingrediens manglet prisanslag (samlet sum er da en delsum). */
  hasUnpricedItems: boolean;
}

const FALLBACK_CATEGORY = "annet" as IngredientCategory;

export interface AggregateShoppingListArgs {
  contributions: readonly ShoppingContribution[];
  metaById: ReadonlyMap<string, ShoppingIngredientMeta>;
  checkedIngredientIds: ReadonlySet<string>;
  categoryOrder: readonly IngredientCategory[];
  categoryLabels: Readonly<Record<IngredientCategory, string>>;
}

/** Bygger den utledede handlelista fra rettenes ingrediensbidrag. Ren funksjon (ingen I/O). */
export function aggregateShoppingList(args: AggregateShoppingListArgs): ShoppingListView {
  // 1. Summer masse per ingrediens. Uspesifiserte bidrag teller ikke i summen, men ingrediensen er med.
  const gramsById = new Map<string, number>();
  const present = new Set<string>();
  for (const contribution of args.contributions) {
    present.add(contribution.ingredientId);
    if (contribution.grams === undefined || !Number.isFinite(contribution.grams)) continue;
    gramsById.set(
      contribution.ingredientId,
      (gramsById.get(contribution.ingredientId) ?? 0) + contribution.grams,
    );
  }

  // 2. Bygg radene med prisanslag fra kiloprisen.
  const items: ShoppingItem[] = [];
  for (const ingredientId of present) {
    const meta = args.metaById.get(ingredientId);
    const grams = gramsById.get(ingredientId);
    const item: ShoppingItem = {
      ingredientId,
      name: meta?.name ?? ingredientId,
      category: meta?.category ?? FALLBACK_CATEGORY,
      grams,
      checked: args.checkedIngredientIds.has(ingredientId),
    };
    if (grams !== undefined && grams > 0 && meta?.nokPerKg !== undefined) {
      const kg = grams / 1000;
      item.priceCentralNok = kg * meta.nokPerKg;
      item.priceLowNok = kg * (meta.nokPerKgLow ?? meta.nokPerKg);
      item.priceHighNok = kg * (meta.nokPerKgHigh ?? meta.nokPerKg);
    }
    items.push(item);
  }

  // 3. Grupper på kategori (domene-rekkefølge), alfabetisk innen kategori.
  const byCategory = new Map<IngredientCategory, ShoppingItem[]>();
  for (const item of items) {
    const list = byCategory.get(item.category) ?? [];
    list.push(item);
    byCategory.set(item.category, list);
  }
  const groups: ShoppingGroup[] = args.categoryOrder
    .filter((category) => byCategory.has(category))
    .map((category) => ({
      category,
      label: args.categoryLabels[category] ?? category,
      items: (byCategory.get(category) ?? []).sort((a, b) =>
        a.name.localeCompare(b.name, "nb-NO"),
      ),
    }));

  // 4. Samlet prisanslag over radene som har pris.
  let totalCentralNok = 0;
  let totalLowNok = 0;
  let totalHighNok = 0;
  let hasBand = false;
  let hasUnpricedItems = false;
  let checkedCount = 0;
  for (const item of items) {
    if (item.checked) checkedCount += 1;
    if (item.priceCentralNok === undefined) {
      hasUnpricedItems = true;
      continue;
    }
    const low = item.priceLowNok ?? item.priceCentralNok;
    const high = item.priceHighNok ?? item.priceCentralNok;
    totalCentralNok += item.priceCentralNok;
    totalLowNok += low;
    totalHighNok += high;
    if (low !== high) hasBand = true;
  }

  return {
    groups,
    itemCount: items.length,
    checkedCount,
    totalCentralNok,
    totalLowNok,
    totalHighNok,
    hasBand,
    hasUnpricedItems,
  };
}
