// Ren, testbar aggregering for «Min handleliste» (ADR 0086). Tar de manglende ingrediensene fra
// alle planlagte retter (allerede utvidet til ett bidrag per (rett, ingrediens)) og:
//   1. summerer massen (gram) per ingrediens på tvers av retter,
//   2. summerer prisanslaget per ingrediens fra rettenes egne linjepriser,
//   3. runder summen opp til hele pakninger og stykker når vi vet hvordan varen selges, og prisen med den (#998),
//   4. grupperer radene på kategori (domene-rekkefølge) og sorterer alfabetisk innen kategori,
//   5. summerer et samlet prisanslag.
//
// Fordi lista bygges på nytt fra de gjenværende rettenes bidrag hver gang, blir «fjern bare den
// slettede rettens fraksjon» et rent biprodukt: kalleren utelater simpelthen den slettede retten.

import {
  addPurchaseNeeds,
  isKnownNeed,
  partOfNeed,
  purchaseFor,
  TAP_WATER_IDS,
  withUnits,
  type IngredientCategory,
  type IsoDate,
  type Purchase,
  type PurchaseNeed,
} from "@etisk-mat/domain";
import { earliestIsoDate } from "@/lib/format-date";
import { purchaseText, shoppingWeightText } from "@/lib/format-quantity";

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
  /** Mengden i pakninger og stykker, uavrundet. Utelatt når vi ikke vet hvordan varen selges. */
  need?: PurchaseNeed;
  /** Rettens prisanslag for ingrediensen (kr, hele oppskriften). Udefinert uten pris eller masse. */
  priceCentralNok?: number;
  priceLowNok?: number;
  priceHighNok?: number;
  /** Prisen kunne ikke rettes for skall, stein o.l. (issue #645). */
  priceUncorrected?: true;
  /** Når den gamle butikkprisen gjaldt, når prisen er anslått fra den. */
  priceEstimatedFrom?: string;
}

/** Hva en åpnet pakke gjør med innkjøpet. */
export interface OpenPack {
  /** Dagen pakken ble åpnet, når det er noe igjen som kan brukes. */
  restFrom: IsoDate | null;
  /** Holdbarheten er usikker, så brukeren bør sjekke datoen på resten. */
  checkDate?: true;
  /** Enheter som må kjøpes utover summen av behovet, fordi en rest ikke holder. Negativt når en rest sparer et kjøp. */
  extra: number;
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
  /** Minst én rett oppgir verken gram eller antall, så `purchase` er for lav. */
  purchaseIncomplete?: true;
  /** Minst én rett mangler masse, så prisen er for lav. */
  priceIncomplete?: true;
  /** En del av mengden er en anslått porsjon. */
  gramsApproximate?: true;
  /** Hele pakninger eller stykker som dekker mengden. Udefinert når vi ikke vet hvordan varen selges. */
  purchase?: Purchase;
  /** Prisanslag for det man kjøper (kr) – hovedtall + typisk spenn. Udefinert uten pris/masse. */
  priceCentralNok?: number;
  priceLowNok?: number;
  priceHighNok?: number;
  priceUncorrected?: true;
  priceEstimatedFrom?: string;
  checked: boolean;
  /** Gram som er krysset av fra før, når det trengs mer. */
  boughtGrams?: number;
  /** Det samme i hele pakninger eller stykker. */
  bought?: Purchase;
  /** Utelatt når ingen åpnet pakke endrer innkjøpet. */
  openPack?: OpenPack;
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
  openPacks?: ReadonlyMap<string, OpenPack>;
  categoryOrder: readonly IngredientCategory[];
  categoryLabels: Readonly<Record<IngredientCategory, string>>;
}

/** Mengden til visning, med «minst» når en rett ikke oppgir den. Null når ingen gjør det. */
export function shoppingAmount({
  grams,
  gramsIncomplete,
  gramsApproximate,
  purchase,
  purchaseIncomplete,
}: ShoppingItem): string | null {
  if (purchase) return `${purchaseIncomplete ? "minst " : ""}${purchaseText(purchase, grams)}`;
  if (grams === undefined) return null;
  return `${gramsIncomplete ? "minst " : gramsApproximate ? "ca. " : ""}${shoppingWeightText(grams)} g`;
}

/** Det som er krysset av fra før, når det trengs mer: «1 boks à 400 g», «200 g». Null når ingenting er det. */
export const boughtAmount = ({ boughtGrams, bought }: ShoppingItem): string | null =>
  bought ? purchaseText(bought) : boughtGrams ? `${shoppingWeightText(boughtGrams)} g` : null;

const PRICES = ["priceCentralNok", "priceLowNok", "priceHighNok"] as const;

type Prices = Partial<Record<(typeof PRICES)[number], number>>;

/**
 * Gjør det summerte behovet om til det man må kjøpe, med prisen for det. `calculated` er delen av prisen som gjelder et
 * beregningsanslag. Den er ikke med i behovet, og øker ikke når behovet rundes opp.
 */
function asPurchase(
  item: ShoppingItem,
  need: PurchaseNeed | undefined,
  calculated: Prices = {},
): ShoppingItem {
  const plain = need && purchaseFor(need);
  if (!plain) return item;
  const { extra = 0 } = item.openPack ?? {};
  const purchase = withUnits(plain, extra);
  const prices = PRICES.flatMap((field) => {
    const price = item[field];
    if (price === undefined) return [];
    const { [field]: fixed = 0 } = calculated;
    return [[field, (price - fixed) * purchase.ratio + fixed] as const];
  });
  const part = item.boughtGrams && item.grams ? item.boughtGrams / item.grams : 0;
  const bought = part > 0 ? purchaseFor(partOfNeed(need, part)) : null;
  const priced = { ...item, ...Object.fromEntries(prices), purchase };
  if (!bought) return priced;
  // Boksen fra den første retten kan ha nok til den neste også. Da er varen handlet.
  return !item.purchaseIncomplete && extra <= 0 && bought.ratio * part >= 1 - need.shortfall
    ? { ...priced, checked: true, boughtGrams: undefined }
    : { ...priced, bought };
}

/** Bygger den utledede handlelista fra rettenes ingrediensbidrag, uten vann fra springen. Ren funksjon (ingen I/O). */
export function aggregateShoppingList(args: AggregateShoppingListArgs): ShoppingListView {
  // 1–3. Summer masse og pris per ingrediens. Uspesifiserte bidrag teller ikke i summene, men
  // ingrediensen er med.
  const itemById = new Map<string, ShoppingItem>();
  const needById = new Map<string, PurchaseNeed | undefined>();
  const calculatedById = new Map<string, Prices>();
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
      openPack: args.openPacks?.get(ingredientId),
    };
    // Mangler én rett kjøpsenhet, er summen bare kjent i gram. En rett uten mengde gir «minst».
    const { need } = contribution;
    if (!toBuy || (contribution.grams === undefined && !(need && isKnownNeed(need)))) {
      item.purchaseIncomplete = true;
    } else {
      const known = needById.get(ingredientId);
      needById.set(
        ingredientId,
        needById.has(ingredientId) ? known && need && addPurchaseNeeds(known, need) : need,
      );
    }
    for (const field of ["grams", ...PRICES] as const) {
      const value = contribution[field];
      if (field === "grams" && !toBuy) continue;
      if (value === undefined || !Number.isFinite(value)) continue;
      item[field] = (item[field] ?? 0) + value;
      if (field === "grams" || toBuy) continue;
      const calculated = calculatedById.get(ingredientId) ?? {};
      calculatedById.set(ingredientId, {
        ...calculated,
        [field]: (calculated[field] ?? 0) + value,
      });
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
  const items = [...itemById.values()].map((item) =>
    asPurchase(item, needById.get(item.ingredientId), calculatedById.get(item.ingredientId)),
  );

  // 4. Grupper på kategori (domene-rekkefølge), alfabetisk innen kategori.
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

  // 5. Samlet prisanslag over radene som har pris.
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
