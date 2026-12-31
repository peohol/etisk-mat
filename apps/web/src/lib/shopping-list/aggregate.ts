// Ren, testbar aggregering for «Min handleliste» (ADR 0086). Tar de manglende ingrediensene fra
// alle planlagte retter (allerede utvidet til ett bidrag per (rett, ingrediens)) og:
//   1. summerer massen (gram) per ingrediens på tvers av retter,
//   2. summerer prisanslaget per ingrediens fra rettenes egne linjepriser (samme regel som oppskriftssiden),
//   3. grupperer radene på kategori (domene-rekkefølge) og sorterer alfabetisk innen kategori,
//   4. summerer et samlet prisanslag.
//
// Fordi lista bygges på nytt fra de gjenværende rettenes bidrag hver gang, blir «fjern bare den
// slettede rettens fraksjon» et rent biprodukt: kalleren utelater simpelthen den slettede retten.

import { TAP_WATER_IDS, type IngredientCategory } from "@etisk-mat/domain";
import { earliestIsoDate } from "@/lib/format-date";
import { fmtQty } from "@/lib/format-quantity";

/** Ett bidrag fra én planlagt rett til handlelista: en manglende ingrediens + dens masse (gram). */
export interface ShoppingContribution {
  ingredientId: string;
  /** Masse i gram for denne retten. Udefinert for ingredienser med uspesifisert mengde (ADR 0054). */
  grams?: number;
  /**
   * Massen er et anslag vi har gjort (ADR 0184). En «portion» sier omtrent hvor mye man trenger. Et rent
   * beregningsanslag («calculation»), som fettet maten tar opp i pannen, gjelder bare prisen og ikke hva man kjøper.
   */
  estimate?: "portion" | "calculation";
  /** Rettens prisanslag for ingrediensen (kr, hele oppskriften). Udefinert uten pris eller masse. */
  priceCentralNok?: number;
  priceLowNok?: number;
  priceHighNok?: number;
  /** Prisen kunne ikke rettes for skall, stein o.l. (issue #645). */
  priceUncorrected?: true;
  /** Når den gamle butikkprisen gjaldt, når prisen er anslått fra den. */
  priceEstimatedFrom?: string;
}

/** Bidraget når retten lages i en annen størrelse enn oppskriften. */
export function scaleContribution(line: ShoppingContribution, scale: number): ShoppingContribution {
  const scaled = (value: number | undefined) => (value === undefined ? undefined : value * scale);
  return {
    ...line,
    grams: scaled(line.grams),
    priceCentralNok: scaled(line.priceCentralNok),
    priceLowNok: scaled(line.priceLowNok),
    priceHighNok: scaled(line.priceHighNok),
  };
}

/** Navn og kategori for en ingrediens, til visning. */
export interface ShoppingIngredientMeta {
  name: string;
  category: IngredientCategory;
}

/** Én rad på handlelista (én ingrediens, summert på tvers av planlagte retter). */
export interface ShoppingItem {
  ingredientId: string;
  name: string;
  category: IngredientCategory;
  /** Summert masse (gram), eller udefinert når alle bidrag var uspesifiserte. */
  grams?: number;
  /** Minst én rett oppgir ikke hvor mye man trenger, så `grams` er for lav. */
  gramsIncomplete?: true;
  /** Minst én rett mangler masse, så prisen er for lav. */
  priceIncomplete?: true;
  /** En del av mengden er en anslått porsjon. */
  gramsApproximate?: true;
  /** Prisanslag for den summerte mengden (kr) – hovedtall + typisk spenn. Udefinert uten pris/masse. */
  priceCentralNok?: number;
  priceLowNok?: number;
  priceHighNok?: number;
  priceUncorrected?: true;
  priceEstimatedFrom?: string;
  checked: boolean;
  /** Gram som er krysset av fra før, når det trengs mer. */
  boughtGrams?: number;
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
  /** True hvis minst én ingrediens manglet pris eller mengde i en av rettene (samlet sum er da en delsum). */
  hasUnpricedItems: boolean;
  /** Navn på varene der prisen ikke kunne rettes for skall, stein o.l. */
  uncorrectedPriceItems: string[];
  /** Navn på varene der prisen er anslått fra en gammel butikkpris. */
  estimatedPriceItems: string[];
}

const FALLBACK_CATEGORY = "annet" as IngredientCategory;

export interface AggregateShoppingListArgs {
  contributions: readonly ShoppingContribution[];
  metaById: ReadonlyMap<string, ShoppingIngredientMeta>;
  checkedIngredientIds: ReadonlySet<string>;
  /** Gram som er krysset av for varene som ikke er dekket. */
  boughtGramsById?: ReadonlyMap<string, number>;
  categoryOrder: readonly IngredientCategory[];
  categoryLabels: Readonly<Record<IngredientCategory, string>>;
}

/** Mengden til visning, med «minst» når en rett ikke oppgir den. Null når ingen gjør det. */
export function shoppingAmount(item: ShoppingItem): string | null {
  if (item.grams === undefined) return null;
  const prefix = item.gramsIncomplete ? "minst " : item.gramsApproximate ? "ca. " : "";
  return `${prefix}${fmtQty(item.grams)} g`;
}

/** Bygger den utledede handlelista fra rettenes ingrediensbidrag, uten vann fra springen. Ren funksjon (ingen I/O). */
export function aggregateShoppingList(args: AggregateShoppingListArgs): ShoppingListView {
  // 1–2. Summer masse og pris per ingrediens. Uspesifiserte bidrag teller ikke i summene, men
  // ingrediensen er med.
  const itemById = new Map<string, ShoppingItem>();
  for (const contribution of args.contributions) {
    const { ingredientId } = contribution;
    if (TAP_WATER_IDS.has(ingredientId)) continue;
    const toBuy = contribution.estimate !== "calculation";
    const meta = args.metaById.get(ingredientId);
    const item = itemById.get(ingredientId) ?? {
      ingredientId,
      name: meta?.name ?? ingredientId,
      category: meta?.category ?? FALLBACK_CATEGORY,
      checked: args.checkedIngredientIds.has(ingredientId),
      boughtGrams: args.boughtGramsById?.get(ingredientId),
    };
    for (const field of ["grams", "priceCentralNok", "priceLowNok", "priceHighNok"] as const) {
      const value = contribution[field];
      if (field === "grams" && !toBuy) continue;
      if (value === undefined || !Number.isFinite(value)) continue;
      item[field] = (item[field] ?? 0) + value;
    }
    if (contribution.estimate === "portion") item.gramsApproximate = true;
    if (contribution.grams === undefined) item.priceIncomplete = true;
    if (contribution.grams === undefined || !toBuy) item.gramsIncomplete = true;
    if (contribution.priceUncorrected) item.priceUncorrected = true;
    item.priceEstimatedFrom = earliestIsoDate(
      item.priceEstimatedFrom,
      contribution.priceEstimatedFrom,
    );
    itemById.set(ingredientId, item);
  }
  const items = [...itemById.values()];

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
      items: (byCategory.get(category) ?? []).sort((a, b) => a.name.localeCompare(b.name, "nb-NO")),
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
    if (item.priceIncomplete) hasUnpricedItems = true;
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
    uncorrectedPriceItems: items.filter((item) => item.priceUncorrected).map((item) => item.name),
    estimatedPriceItems: items.filter((item) => item.priceEstimatedFrom).map((item) => item.name),
  };
}
