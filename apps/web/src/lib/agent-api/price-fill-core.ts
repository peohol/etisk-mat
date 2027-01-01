// Ren kjerne for pris i agentflyten (ADR 0177): kandidatvisning, utregning av en prisversjon fra
// varene agenten valgte, og gjenkjenning av agentens egen versjon ved underkjenning. Ingen database
// eller nettverk her (Kassalapp-kallet injiseres), så alt kan enhetstestes.
import {
  bandItemForm,
  daysBetween,
  ediblePrice,
  formatPriceLookupKey,
  formatStoreProduct,
  isDrainedWeight,
  isReadyStock,
  FRESH_PRICE_WINDOW_DAYS,
  isEan,
  MAX_PRICE_AGE_YEARS,
  parseStoreProduct,
  priceAge,
  PRICE_ITEM_FORM_LABELS,
  PRICE_RATIONALE_MAX,
  type EdiblePriceGap,
  type Ingredient,
  type IngredientPriceSnapshot,
  type MarkedPriceLookupItem,
  type NewIngredientPriceSnapshot,
  type PriceObservation,
} from "@etisk-mat/domain";
import type { IngredientCurrentPrice, PriceCandidate } from "@etisk-mat/agent-api";
import { lookupMassFacts } from "./mass-facts";
import {
  disputedPackageSizes,
  computePriceBand,
  currentPriceDate,
  currentPriceNok,
  splitByFreshness,
  DRAINED_FRACTION_TABLES,
  drainedFractionFor,
  KASSALAPP_CATEGORY_MIN_LENGTH,
  kassalappProductToObservation,
  KassalappRateLimitError,
  nonRepresentativeFlags,
  preferGroceryStores,
  PRICE_PER_KG_REASON_TEXT,
  priceBandLimits,
  priceItemsOf,
  productPricePerKg,
  storeTypeOf,
  withSharedPackageSize,
  type KassalappProduct,
  type KassalappSearchPage,
  type PriceAdjustment,
  type PriceExpansion,
  type PricePerKgContext,
  type PricePerKgReason,
  type ResolvedPackageWeight,
  type StoreType,
} from "@etisk-mat/public-data";

/**
 * Tetthet og vekt per stykk prisen regnes om med. Ingrediensens egne tall går først; mangler de, hentes
 * de deterministisk fra godkjente kilder (Matvaretabellen, ellers FAO/INFOODS) med samme oppslag som
 * kildekortet for volum og vekt bruker. Aldri fra en LLM (prinsipp 9).
 */
export function priceMassContext(
  ingredient: Pick<Ingredient, "id" | "canonicalName" | "densityGramPerMl" | "gramPerPiece">,
  options: {
    assumeWaterDensity?: boolean;
    allowDrainedFraction?: boolean;
    /** Tettheten ingrediensen har fått via et datalån (ADR 0130), når den har det. */
    borrowedDensity?: number;
  } = {},
): PriceMassContext {
  // Regelen om å regne som vann er også lagt inn som et datalån fra vann, så oppskriftene bruker den
  // (ADR 0184 pkt. 7). Da er tettheten på ingrediensen den samme antakelsen, og prisen skal merkes.
  const ownDensity =
    options.assumeWaterDensity === true &&
    options.borrowedDensity === WATER_DENSITY_GRAM_PER_ML &&
    ingredient.densityGramPerMl === options.borrowedDensity
      ? undefined
      : ingredient.densityGramPerMl;
  const sourced =
    ownDensity === undefined || ingredient.gramPerPiece === undefined
      ? lookupMassFacts(ingredient.id, ingredient.canonicalName)
      : undefined;
  const knownDensity = ownDensity ?? sourced?.densityGramPerMl;
  // Redaksjonens regel (ADR 0184, `assume_water_density`) gjelder bare når ingen kilde har tettheten.
  const densityAssumed = knownDensity === undefined && options.assumeWaterDensity === true;
  const densityGramPerMl = densityAssumed ? WATER_DENSITY_GRAM_PER_ML : knownDensity;
  const gramPerPiece = ingredient.gramPerPiece ?? sourced?.gramPerPiece;
  return {
    ...(densityGramPerMl !== undefined ? { densityGramPerMl } : {}),
    ...(gramPerPiece !== undefined ? { gramPerPiece } : {}),
    ...(densityAssumed ? { densityAssumed: true as const } : {}),
    ...(options.allowDrainedFraction ? { allowDrainedFraction: true } : {}),
    ...(isReadyStock(ingredient.canonicalName) ? { readyStock: true } : {}),
  };
}

/** Tettheten og vekten prisen regnes om med, og om tettheten er redaksjonens antakelse (vann). */
export interface PriceMassContext extends PricePerKgContext {
  densityAssumed?: true;
}

/** Vannets tetthet (g/ml) ved romtemperatur, avrundet; brukes bare som merket antakelse. */
export const WATER_DENSITY_GRAM_PER_ML = 1;

/** Fast merknad på en pris som bygger på antatt tetthet, så antakelsen alltid er sporbar. */
export const WATER_DENSITY_ASSUMPTION_NOTE =
  "Antakelse etter redaksjonens regel: tettheten er regnet som vann (1 g/ml) fordi ingen godkjent kilde har den.";

/**
 * Om en lagret pris bygger på antatt tetthet: når hovedvaren eller en vare i «typisk spenn» faktisk er
 * regnet fra volum.
 */
export function usesAssumedDensity(
  counted: readonly PriceObservation[],
  ctx: PriceMassContext,
): boolean {
  return ctx.densityAssumed === true && counted.some((row) => row.basis === "volume");
}

/** Fast merknad på en pris der avrent vekt er anslått med standardens andel (ADR 0191). */
export function drainedFractionNote(source: string): string {
  return `Antakelse etter redaksjonens regel: avrent vekt er anslått med minste avrente andel fra ${source}, så prisen per kilo er et øvre anslag.`;
}

/** Fast merknad på en pris der avrent vekt er regnet fra ingredienslisten (#870). */
export const DRAINED_SHARE_NOTE =
  "Vekten er regnet uten væsken, med andelen produsenten oppgir i ingredienslisten. Den gjelder varen slik den ble lagt i pakningen, og er en tilnærming til avrent vekt.";

/** Hva pakningsstørrelsen betyr for en ingrediens som er ferdig kraft (#871). */
export const READY_STOCK_NOTE =
  "Prisen gjelder ferdig kraft: pakningsstørrelsen er hvor mye kraft pakningen gir, ikke vekten på terninger eller pulver.";

/** Alle faste antakelsesmerknader, i den rekkefølgen de settes på en begrunnelse. */
const PRICE_ASSUMPTION_NOTES: readonly string[] = [
  WATER_DENSITY_ASSUMPTION_NOTE,
  DRAINED_SHARE_NOTE,
  ...new Set(DRAINED_FRACTION_TABLES.map((table) => drainedFractionNote(table.source))),
];

/**
 * Antakelsene prisen faktisk bygger på (tetthet som vann, beregnet avrent vekt), som faste merknader i fast
 * rekkefølge. Tom liste = ingen antakelse.
 */
export function priceAssumptionNotes(
  counted: readonly PriceObservation[],
  ctx: PriceMassContext,
): string[] {
  const used = new Set<string>();
  if (usesAssumedDensity(counted, ctx)) used.add(WATER_DENSITY_ASSUMPTION_NOTE);
  for (const row of counted) {
    if (row.weightSource === "drained_share") used.add(DRAINED_SHARE_NOTE);
    if (row.weightSource !== "drained_estimated") continue;
    const fraction = drainedFractionFor(row.productName);
    if (fraction) used.add(drainedFractionNote(fraction.source));
  }
  return PRICE_ASSUMPTION_NOTES.filter((note) => used.has(note));
}

/**
 * Begrunnelsen som lagres: agentens egen, pluss de faste merknadene for antakelsene prisen bygger på.
 * Agentens tekst kortes ved behov så summen holder seg innenfor databasens grense.
 */
export function storedPriceRationale(rationale: string, notes: readonly string[]): string {
  const own = rationale.trim();
  if (notes.length === 0) return own;
  const suffix = notes.join(" ");
  const room = PRICE_RATIONALE_MAX - suffix.length - 1;
  return `${own.slice(0, room).trimEnd()} ${suffix}`;
}

/** Alle begrunnelser en agentfylling kan ha blitt lagret med (hver kombinasjon av merknader). */
function storedPriceRationaleVariants(rationale: string): string[] {
  const variants: string[] = [];
  for (let mask = 0; mask < 1 << PRICE_ASSUMPTION_NOTES.length; mask += 1) {
    const notes = PRICE_ASSUMPTION_NOTES.filter((_, index) => (mask & (1 << index)) !== 0);
    variants.push(storedPriceRationale(rationale, notes));
  }
  return variants;
}

/** Kodens kr/kg for én Kassalapp-vare, eller hvorfor den ikke kan regnes om. */
function priceOf(product: KassalappProduct, ctx: PricePerKgContext) {
  return productPricePerKg({ ...product, currentPrice: currentPriceNok(product) ?? null }, ctx);
}

/**
 * Butikken i midten (nedre median av prisen `priceOfRow` gir). Laveste pris lot en enkelt utsalgsbutikk eller avvikende
 * pakning styre tallet (pilotfunn 2026-12-09); midten er robust mot én avviker i hver retning og er
 * fortsatt en ekte observasjon fra én butikk.
 */
function typicalByPrice<T extends { nokPerKg: number }>(
  rows: readonly T[],
  priceOfRow: (row: T) => number = (row) => row.nokPerKg,
): T | undefined {
  const sorted = [...rows].sort((a, b) => priceOfRow(a) - priceOfRow(b));
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

/**
 * Butikken i midten blant butikkene som teller med (`counted`): de med fersk pris, og av dem bare dagligvare
 * når varen finnes der. Kassalapp beholder den siste prisen fra butikker den ikke lenger følger, og de prisene
 * kan være flere år gamle (#640). Grossister og restsalg tar andre priser enn folk vanligvis betaler (#641).
 */
function typicalAmongCounted<T extends { nokPerKg: number }>(
  rows: readonly T[],
  of: {
    priceDate: (row: T) => string | null | undefined;
    storeType: (row: T) => StoreType;
    price?: (row: T) => number;
  },
): { typical: T | undefined; counted: T[]; outdated: T[]; notGrocery: T[] } {
  const { fresh, outdated } = splitByFreshness(rows, of.priceDate);
  const { counted, others } = preferGroceryStores(fresh, of.storeType);
  return { typical: typicalByPrice(counted, of.price), counted, outdated, notGrocery: others };
}

/** Om prisen var gammel allerede da den ble hentet. */
function isOldPrice(priceDate: string | null | undefined, retrievedAt: string): boolean {
  return priceDate ? daysBetween(priceDate, retrievedAt) > FRESH_PRICE_WINDOW_DAYS : false;
}

/** Om prisen var for gammel til å brukes allerede da den ble hentet. */
function isExpiredPrice(priceDate: string | null | undefined, retrievedAt: string): boolean {
  return priceAge({ sourcePriceDate: priceDate, retrievedAt }, new Date(retrievedAt)) === "expired";
}

/** Datoen slik den vises i merknader (YYYY-MM-DD). */
const dateOnly = (iso: string | null | undefined): string => iso?.slice(0, 10) ?? "ukjent dato";

/** Flagget på en vare som ikke har en fersk, brukbar pris i noen dagligvarebutikk. */
const notGroceryFlag = (storeType: StoreType): string =>
  `ingen fersk pris i dagligvare (prisen er fra ${storeType})`;

/** Hvorfor en butikk med pris ikke teller med i butikken i midten. */
const OUTDATED_STORE_REASON = `prisen er over ${FRESH_PRICE_WINDOW_DAYS} dager eldre enn den nyeste`;
const notGroceryReason = (storeType: StoreType): string =>
  `${storeType}, og varen har fersk pris i dagligvare`;

/** Merker varer med en kilopris langt fra de andre treffene; oftest feil pakningsstørrelse i kilden. */
const UNUSUAL_PRICE_FLAG = "uvanlig kilopris";
/** Så mange ganger må kiloprisen avvike fra de andre treffene. Vidt, så dyre varianter ikke merkes. */
const UNUSUAL_PRICE_FACTOR = 20;
/** Merker varer der ingen butikk har en fersk pris. */
const OLD_PRICE_FLAG = "gammel pris";
/** Merker varer med en pris som er for gammel til å brukes. */
const EXPIRED_PRICE_FLAG = `for gammel pris (over ${MAX_PRICE_AGE_YEARS} år)`;
/** Færre sammenlignbare treff enn dette sier ikke hva som er vanlig. */
const UNUSUAL_PRICE_MIN_PEERS = 5;

const formatSize = ({ weight, unit }: { weight: number; unit: string }): string =>
  `${weight.toLocaleString("nb-NO", { maximumFractionDigits: 3 })} ${unit}`;

/**
 * Koden agenten velger varen med: strekkoden, ellers butikkens rad i Kassalapp (#639). `null` når varen
 * verken har strekkode eller id og butikk.
 */
function lookupCodeOf(product: KassalappProduct): string | null {
  const ean = product.ean?.trim() ?? "";
  if (isEan(ean)) return ean;
  const storeCode = product.store?.code;
  if (product.id === undefined || !storeCode) return null;
  const code = formatStoreProduct({ productId: product.id, storeCode });
  return parseStoreProduct(code) ? code : null;
}

/** Sier fra når pakningsvekten er noe annet enn det som står på pakningen. */
function packageWeightNote(
  { source }: ResolvedPackageWeight,
  ctx: PricePerKgContext,
): string | null {
  if (ctx.readyStock) return READY_STOCK_NOTE;
  return source === "drained_share" ? DRAINED_SHARE_NOTE : null;
}

/**
 * Viser én vare slik agenten trenger den: hva den er, butikkene som har den, og kodens kr/kg (eller hvorfor
 * ikke). `offers` er samme strekkode i ulike butikker, eller én butikkvare uten strekkode.
 */
export function toPriceCandidate(
  offers: readonly [KassalappProduct, ...KassalappProduct[]],
  ctx: PricePerKgContext,
  retrievedAt: string = new Date().toISOString(),
): PriceCandidate {
  const priced = withSharedPackageSize(offers[0].ean, offers).map((product) => {
    const price = priceOf(product, ctx);
    return {
      product,
      price,
      nokPerKg: price.ok ? round2(price.nokPerKg) : null,
      priceDate: currentPriceDate(product),
      storeType: storeTypeOf(product),
    };
  });
  const {
    typical: middle,
    outdated,
    notGrocery,
  } = typicalAmongCounted(
    priced.filter((offer): offer is typeof offer & { nokPerKg: number } => offer.nokPerKg !== null),
    { priceDate: (offer) => offer.priceDate, storeType: (offer) => offer.storeType },
  );
  const typical = middle ?? priced[0]!;
  const notCounted = new Map([
    ...outdated.map((offer) => [offer.product, OUTDATED_STORE_REASON] as const),
    ...notGrocery.map((offer) => [offer.product, notGroceryReason(offer.storeType)] as const),
  ]);
  const { product, price } = typical;
  const disputed = price.ok ? undefined : disputedPackageSizes(product, ctx);
  const ownCode = product.ean?.trim() || null;
  const ean = ownCode && isEan(ownCode) ? ownCode : null;
  return {
    ean,
    lookupCode: lookupCodeOf(product),
    shortCode: ean ? null : ownCode,
    name: product.name,
    brand: product.brand ?? null,
    category: product.category?.map((c) => c.name).join(" › ") || null,
    store: product.store?.name ?? null,
    // Rader uten butikk er grossistens opplysninger, ikke et sted varen selges.
    stores: priced
      .filter((offer) => offer.product.store || offer.nokPerKg !== null)
      .map((offer) => ({
        store: offer.product.store?.name ?? null,
        storeType: offer.storeType,
        packagePriceNok: currentPriceNok(offer.product) ?? null,
        nokPerKg: offer.nokPerKg,
        priceDate: offer.priceDate,
        notCountedReason: offer.price.ok
          ? (notCounted.get(offer.product) ?? null)
          : PRICE_PER_KG_REASON_TEXT[offer.price.reason],
      })),
    // En vare uten strekkode er bare én rad.
    storesComplete: ean === null,
    packageWeight: price.package?.weight ?? null,
    packageUnit: price.package?.unit ?? null,
    packageSizeFromOtherStore: price.package?.source === "other_store",
    drainedWeight: price.package !== undefined && isDrainedWeight(price.package.source),
    packageWeightNote: price.package ? packageWeightNote(price.package, ctx) : null,
    packagePriceNok: currentPriceNok(product) ?? null,
    nokPerKg: typical.nokPerKg,
    priceDate: typical.priceDate,
    notConvertibleReason: price.ok ? null : PRICE_PER_KG_REASON_TEXT[price.reason],
    flags: [
      ...nonRepresentativeFlags(offers),
      ...(middle && middle.storeType !== "dagligvare" ? [notGroceryFlag(middle.storeType)] : []),
      ...(disputed
        ? [`ulik pakningsvekt i butikkene (${disputed.map(formatSize).join(" og ")})`]
        : []),
      ...(isExpiredPrice(typical.priceDate, retrievedAt)
        ? [EXPIRED_PRICE_FLAG]
        : isOldPrice(typical.priceDate, retrievedAt)
          ? [OLD_PRICE_FLAG]
          : []),
    ],
    matchedTerms: [],
    url: product.url?.trim() || null,
  };
}

/** Bøyninger der varenavnet fortsatt er selve ordet: «banan» → «bananer», «potet» → «poteter». */
const NOUN_ENDINGS = ["", "e", "r", "er", "en", "et"];

/**
 * Hvor godt et varenavn passer søkeordet (lavest er best). Brukes bare til rekkefølgen, aldri til å velge
 * eller utelukke en vare. Siste ledd bestemmer hva et norsk sammensatt ord er: «lettmelk» er melk, mens
 * «melkesjokolade» ikke er det.
 */
function nameRank(name: string, query: string): number {
  const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}]+/gu) ?? [];
  const terms = words(query);
  const [first = "", ...rest] = words(name);
  const isTerm = (word: string): boolean =>
    terms.some((term) => NOUN_ENDINGS.some((ending) => word === term + ending));
  if (isTerm(first)) return 0;
  if (terms.some((term) => first.endsWith(term))) return 1;
  return rest.some(isTerm) ? 2 : 3;
}

/** `nameRank` for det søkeordet som passer best. */
function bestNameRank(name: string, queries: readonly string[]): number {
  return Math.min(...queries.map((query) => nameRank(name, query)));
}

/**
 * Merker kandidater med en kilopris som er urimelig langt fra den midterste blant treffene som passer
 * søkeordet, så de havner sist og agenten ser hvorfor.
 */
function flagUnusualPrices(
  candidates: readonly PriceCandidate[],
  queries: readonly string[],
): PriceCandidate[] {
  const peers = candidates.filter(
    (candidate): candidate is PriceCandidate & { nokPerKg: number } =>
      candidate.nokPerKg !== null &&
      candidate.flags.length === 0 &&
      bestNameRank(candidate.name, queries) <= 1,
  );
  const typical = typicalByPrice(peers);
  if (!typical || peers.length < UNUSUAL_PRICE_MIN_PEERS) return [...candidates];
  return candidates.map((candidate) => {
    if (candidate.nokPerKg === null) return candidate;
    const ratio = candidate.nokPerKg / typical.nokPerKg;
    return ratio > UNUSUAL_PRICE_FACTOR || ratio < 1 / UNUSUAL_PRICE_FACTOR
      ? { ...candidate, flags: [...candidate.flags, UNUSUAL_PRICE_FLAG] }
      : candidate;
  });
}

/** Treffene på ett søkeord. */
export interface PriceTermResult extends KassalappSearchPage {
  query: string;
}

/**
 * Slår sammen treffene på alle søkeordene til én kandidat per vare og setter de mest aktuelle først. En
 * strekkode er samme vare i alle butikker. Varer uten strekkode slås aldri sammen, for den korte koden kan
 * bety ulike varer i ulike butikker (#639).
 */
export function rankPriceCandidates(
  searches: readonly PriceTermResult[],
  ctx: PricePerKgContext,
  retrievedAt: string = new Date().toISOString(),
): PriceCandidate[] {
  const queries = searches.map((search) => search.query);
  const termsByKey = new Map<string, Set<string>>();
  const offersByKey = new Map<string, [KassalappProduct, ...KassalappProduct[]]>();
  const seen = new Set<number>();
  for (const { product, query } of searches.flatMap(({ products, query }) =>
    products.map((product) => ({ product, query })),
  )) {
    const code = lookupCodeOf(product);
    if (!code) continue;
    termsByKey.set(code, (termsByKey.get(code) ?? new Set()).add(query));
    // Samme butikkrad kan komme fra flere søk.
    if (product.id !== undefined) {
      if (seen.has(product.id)) continue;
      seen.add(product.id);
    }
    const offers = offersByKey.get(code);
    if (offers) offers.push(product);
    else offersByKey.set(code, [product]);
  }
  const order = (candidate: PriceCandidate): number[] => [
    candidate.flags.length > 0 ? 1 : 0,
    candidate.nokPerKg === null ? 1 : 0,
    bestNameRank(candidate.name, queries),
    -candidate.stores.length,
  ];
  const candidates = [...offersByKey].map(([code, offers]) => ({
    ...toPriceCandidate(offers, ctx, retrievedAt),
    matchedTerms: [...(termsByKey.get(code) ?? [])],
  }));
  return flagUnusualPrices(candidates, queries)
    .map((candidate) => ({ candidate, key: order(candidate) }))
    .sort((a, b) => {
      const index = a.key.findIndex((value, i) => value !== b.key[i]);
      return index === -1 ? 0 : a.key[index]! - b.key[index]!;
    })
    .map(({ candidate }) => candidate);
}

/**
 * Så mange varer slås opp på strekkoden per søk, så kvoten rekker til søkene: de mest aktuelle med kilopris,
 * og like mange som mangler den.
 */
const MAX_BARCODE_LOOKUPS = 5;

/** Grunnene en annen rad for strekkoden kan rette opp, fordi den oppgir størrelsen eller den avrente vekten. */
const OTHER_ROWS_MAY_SOLVE: ReadonlySet<string> = new Set(
  (
    [
      "missing_weight",
      "package_size_conflict",
      "package_size_disputed",
      "drained_weight_unknown",
      "stock_yield_unknown",
    ] satisfies PricePerKgReason[]
  ).map((reason) => PRICE_PER_KG_REASON_TEXT[reason]),
);

/** Forbeholdet når varen ikke er slått opp: da kan den likevel ha en brukbar pris når den lagres (#665). */
export const UNCHECKED_ROWS_CAVEAT =
  "gjelder bare radene søket fant; alle butikkene hentes når prisen lagres, så varen kan likevel være brukbar";

/**
 * Kandidatene, der de mest aktuelle er regnet av alle radene for strekkoden (`storesComplete`), som når
 * prisen lagres. Søket gir bare rader som passer søkeordet og har pris, mens den avrente vekten kan stå på en
 * rad som mangler (#807, #810). Varer uten kilopris slås opp når en annen rad kan ha det som mangler (#665). Er
 * kvoten brukt opp, eller feiler et oppslag, vises varen slik søket ga den, med forbehold når den mangler pris.
 */
export async function rankCompletedCandidates(
  searches: readonly PriceTermResult[],
  ctx: PricePerKgContext,
  source: Pick<PriceSource, "fetchByEan"> & { takeCall: () => number },
  retrievedAt: string = new Date().toISOString(),
): Promise<PriceCandidate[]> {
  const ranked = rankPriceCandidates(searches, ctx, retrievedAt);
  const isUnresolved = ({ notConvertibleReason }: PriceCandidate): boolean =>
    notConvertibleReason !== null && OTHER_ROWS_MAY_SOLVE.has(notConvertibleReason);
  const withCaveat = (candidate: PriceCandidate): PriceCandidate =>
    isUnresolved(candidate) && !candidate.storesComplete
      ? {
          ...candidate,
          notConvertibleReason: `${candidate.notConvertibleReason} (${UNCHECKED_ROWS_CAVEAT})`,
        }
      : candidate;
  const mostRelevant = (candidates: readonly PriceCandidate[]): string[] =>
    candidates.flatMap(({ ean }) => ean ?? []).slice(0, MAX_BARCODE_LOOKUPS);
  const wanted = [
    ...mostRelevant(ranked.filter(({ nokPerKg }) => nokPerKg !== null)),
    ...mostRelevant(ranked.filter(isUnresolved)),
  ];
  const lookups: Array<Promise<[string, KassalappProduct[]]>> = [];
  for (const ean of wanted) {
    if (source.takeCall() > 0) break;
    lookups.push(source.fetchByEan(ean).then((rows) => [ean, rows]));
  }
  const rowsByEan = new Map(
    (await Promise.allSettled(lookups)).flatMap((lookup) =>
      lookup.status === "fulfilled" && lookup.value[1].length > 0 ? [lookup.value] : [],
    ),
  );
  if (rowsByEan.size === 0) return ranked.map(withCaveat);
  const completed = searches.map((search) => {
    const eans = new Set(search.products.map(({ ean }) => ean?.trim() ?? ""));
    const known = new Set(search.products.map(({ id }) => id));
    const extra = [...eans].flatMap((ean) => rowsByEan.get(ean) ?? []);
    return {
      ...search,
      products: [...search.products, ...extra.filter(({ id }) => !known.has(id))],
    };
  });
  return rankPriceCandidates(completed, ctx, retrievedAt).map((candidate) =>
    candidate.ean && rowsByEan.has(candidate.ean)
      ? { ...candidate, storesComplete: true }
      : withCaveat(candidate),
  );
}

/**
 * Søker etter priskandidater. Kassalapp sorterer ikke etter relevans, så for vanlige råvarer («sukker»,
 * «melk») ligger hverdagsvaren bak de hundre første treffene. Er det brede søket kuttet, søker vi derfor
 * også i varekategorier som heter det samme som søkeordet, og slår treffene sammen. Oppgir agenten selv en
 * kategori, brukes bare den.
 */
export async function searchPriceProducts(input: {
  query: string;
  category?: string;
  search: (query: string, category?: string) => Promise<KassalappSearchPage>;
  /** Om kvoten tillater et ekstra søk nå. */
  canSearchAgain: () => boolean;
}): Promise<KassalappSearchPage> {
  const { query, category, search } = input;
  const page = await search(query, category);
  const canUseAsCategory = query.length >= KASSALAPP_CATEGORY_MIN_LENGTH && !/\d/.test(query);
  if (!page.hasMore || category !== undefined || !canUseAsCategory || !input.canSearchAgain()) {
    return page;
  }
  try {
    const inCategory = await search(query, query);
    return { products: [...page.products, ...inCategory.products], hasMore: true };
  } catch {
    return page; // Det brede søket er fortsatt gyldig, og svaret sier at det finnes flere treff.
  }
}

/**
 * Søker på flere ord etter tur. Er kvoten brukt opp, eller feiler et søk, beholdes treffene som er hentet,
 * og resten av ordene meldes som ikke søkt på. Feiler det første søket, feiler hele oppslaget.
 */
export async function searchPriceTerms(input: {
  queries: readonly string[];
  category?: string;
  search: (query: string, category?: string) => Promise<KassalappSearchPage>;
  /** Tar ett kall av kvoten: 0 når det er lov, ellers sekunder å vente. */
  takeCall: () => number;
}): Promise<
  | { ok: true; searches: PriceTermResult[]; skipped: string[] }
  | { ok: false; code: "unavailable" | "error"; message: string }
> {
  const { queries, category, search, takeCall } = input;
  const searches: PriceTermResult[] = [];
  for (const [index, query] of queries.entries()) {
    const skipped = queries.slice(index);
    const waitSeconds = takeCall();
    if (waitSeconds > 0) {
      if (index > 0) return { ok: true, searches, skipped };
      return { ok: false, code: "unavailable", message: rateLimitMessage(waitSeconds) };
    }
    try {
      const page = await searchPriceProducts({
        query,
        ...(category !== undefined ? { category } : {}),
        search,
        canSearchAgain: () => takeCall() === 0,
      });
      searches.push({ query, ...page });
    } catch (error) {
      if (index > 0) return { ok: true, searches, skipped };
      return { ok: false, code: "error", message: kassalappErrorMessage(error) };
    }
  }
  return { ok: true, searches, skipped: [] };
}

/** Enkel grense for antall kall i et glidende vindu. `take` gir 0 når kallet er lov, ellers sekunder å vente. */
export function createCallLimiter(limit: number, windowMs: number) {
  const calls: number[] = [];
  return {
    take(now: number): number {
      while (calls.length > 0 && now - calls[0]! >= windowMs) calls.shift();
      if (calls.length >= limit) return Math.ceil((calls[0]! + windowMs - now) / 1000);
      calls.push(now);
      return 0;
    },
  };
}

/** Svaret til agenten når søkekvoten er brukt opp, med hvor lenge den må vente. */
export function rateLimitMessage(seconds: number): string {
  return `For mange kall til Kassalapp akkurat nå. Prøv igjen om ${seconds} sekunder.`;
}

/** Svaret til agenten når et Kassalapp-kall feiler. */
export function kassalappErrorMessage(error: unknown): string {
  return error instanceof KassalappRateLimitError
    ? rateLimitMessage(error.retryAfterSeconds)
    : "Kassalapp svarte ikke. Prøv igjen om litt.";
}

/** Butikkene som ikke teller med i prisen for en vare, og hvorfor; null når alle gjør det. */
function leftOutStoresNote(
  code: string,
  products: readonly KassalappProduct[],
  ctx: PricePerKgContext,
): string | null {
  const leftOut = products.flatMap((product) => {
    const price = priceOf(product, ctx);
    // Grossistrader uten pris er ikke butikker prisen kunne ha bygd på.
    if (price.ok || currentPriceNok(product) == null) return [];
    return [
      `${product.store?.name ?? "ukjent butikk"} (${PRICE_PER_KG_REASON_TEXT[price.reason]})`,
    ];
  });
  return leftOut.length > 0
    ? `Butikker som ikke teller med for ${code}: ${leftOut.join(", ")}.`
    : null;
}

export type ObserveOutcome =
  /** `notes`: det agenten må vite om resultatet, f.eks. butikker og spennvarer som falt ut. */
  /** `counted`: varene tallene bygger på (hovedvaren og spennvarene som ble med i «typisk spenn»). */
  | { ok: true; observation: PriceObservation; notes: string[]; counted: PriceObservation[] }
  | { ok: false; code: "invalid_lookup" | "error"; message: string };

/** Hvorfor en pris brukes uten korreksjon for det som ikke spises, i klartekst. */
export const EDIBLE_PRICE_GAP_TEXT: Readonly<Record<EdiblePriceGap, string>> = {
  missing_item_form:
    "Vi vet ikke om varen er hel eller renset, så prisen er ikke rettet for skall, stein o.l.",
  missing_edible_fraction:
    "Varen er hel, men ingrediensen mangler spiselig andel fra Matvaretabellen, så prisen er ikke rettet for skall, stein o.l.",
};

interface PriceSource {
  fetchByEan: (ean: string) => Promise<KassalappProduct[]>;
  fetchById: (id: number) => Promise<KassalappProduct | undefined>;
}

type ObserveFailure = Extract<ObserveOutcome, { ok: false }>;
const invalidLookup = (message: string): ObserveFailure => ({
  ok: false,
  code: "invalid_lookup",
  message,
});

/** Butikkradene for én kode i oppslaget. En butikkvare må fortsatt høre til butikken agenten oppga. */
async function fetchCode(
  code: string,
  source: PriceSource,
): Promise<{ ok: true; products: KassalappProduct[] } | ObserveFailure> {
  const wanted = parseStoreProduct(code);
  try {
    if (!wanted) {
      return { ok: true, products: withSharedPackageSize(code, await source.fetchByEan(code)) };
    }
    const product = await source.fetchById(wanted.productId);
    if (!product) return { ok: true, products: [] };
    if (product.store?.code !== wanted.storeCode) {
      return invalidLookup(
        `Vare ${wanted.productId} i Kassalapp er «${product.name}» hos ${product.store?.code ?? "ukjent butikk"}, ikke ${wanted.storeCode}. Bruk lookupCode fra price_candidates.`,
      );
    }
    const own = lookupCodeOf(product);
    if (own !== null && own !== code) {
      return invalidLookup(`«${product.name}» har strekkode. Bruk ${own} i stedet for ${code}.`);
    }
    return { ok: true, products: [product] };
  } catch (error) {
    return { ok: false, code: "error", message: kassalappErrorMessage(error) };
  }
}

const storeName = (row: PriceObservation): string => row.store ?? "ukjent butikk";

/**
 * Hvorfor kodene agenten slo sammen ikke kan være samme vare, eller null. Hver butikk skal telle én gang,
 * og en pris langt fra de andre tyder på feil vare.
 */
function sameItemProblem(
  counted: readonly PriceObservation[],
  typical: PriceObservation,
  codeOf: ReadonlyMap<PriceObservation, string>,
  perEdibleKg: (row: PriceObservation) => number,
): string | null {
  const codeByStore = new Map<string, string>();
  const { lo, hi } = priceBandLimits(perEdibleKg(typical));
  for (const row of counted) {
    const code = codeOf.get(row)!;
    const other = codeByStore.get(storeName(row));
    if (other !== undefined && other !== code) {
      return `${storeName(row)} har fersk pris både på ${other} og ${code}. Behold bare den ene i varen.`;
    }
    codeByStore.set(storeName(row), code);
    const price = perEdibleKg(row);
    if (price < lo || price > hi) {
      return `${code} («${row.productName}», ${storeName(row)}, ${row.nokPerKg} kr/kg) ligger for langt fra de andre kodene til å være samme vare. Fjern den fra varen.`;
    }
  }
  return null;
}

/**
 * Regner ut en prisversjon fra varene agenten valgte. Alle kodene hentes på nytt fra Kassalapp, og
 * butikken i midten gjelder for varen (`typicalAmongCounted`), også når varen har flere koder (#639).
 * Første vare er hovedvaren; alle varene sammen gir «typisk spenn» (ADR 0080).
 *
 * Butikker og varer sammenlignes på pris per spiselig kilo (issue #645): samme egg kan stå per stykk i én
 * butikk (uten skall) og per kilo i en annen (med skall). Raden lagrer butikkens egne kilopriser og merkene.
 */
export async function observePrice(
  input: PriceSource & {
    ingredientId: string;
    items: readonly MarkedPriceLookupItem[];
    /** Spiselig andel av hel vare, når den er kjent. */
    edibleFraction?: number;
    ctx: PricePerKgContext;
    retrievedAt: string;
  },
): Promise<ObserveOutcome> {
  const typicalPerItem: PriceObservation[] = [];
  const notes: string[] = [];
  const perEdibleKg = (row: PriceObservation) => ediblePrice(row, input.edibleFraction).nokPerKg;
  for (const [index, { codes, itemForm }] of input.items.entries()) {
    const label = codes.join("+");
    const rows: PriceObservation[] = [];
    const codeOf = new Map<PriceObservation, string>();
    const storeTypes = new Map<PriceObservation, StoreType>();
    for (const code of codes) {
      const fetched = await fetchCode(code, input);
      if (!fetched.ok) return fetched;
      const { products } = fetched;
      const priced = products.flatMap((product): PriceObservation[] => {
        const row = kassalappProductToObservation(
          input.ingredientId,
          code,
          product,
          input.ctx,
          input.retrievedAt,
        );
        if (!row) return [];
        const observation = { ...row, ean: isEan(code) ? row.ean : null, itemForm };
        codeOf.set(observation, code);
        storeTypes.set(observation, storeTypeOf(product));
        return [observation];
      });
      if (priced.length === 0) {
        const named = isEan(code) ? `strekkode ${code}` : `kode ${code}`;
        const [first] = products;
        const failed = first ? priceOf(first, input.ctx) : undefined;
        const reason = failed && !failed.ok ? `: ${PRICE_PER_KG_REASON_TEXT[failed.reason]}` : "";
        return invalidLookup(
          first
            ? `Varen med ${named} («${first.name}») kan ikke regnes om til kr/kg${reason}. Velg en annen vare, eller fjern den fra lookupKey.`
            : `Fant ingen vare med ${named} i Kassalapp.`,
        );
      }
      rows.push(...priced);
      const leftOut = leftOutStoresNote(code, products, input.ctx);
      if (leftOut) notes.push(leftOut);
    }
    const storeType = (row: PriceObservation): StoreType => storeTypes.get(row)!;
    const { typical, counted, outdated, notGrocery } = typicalAmongCounted(rows, {
      priceDate: (row) => row.sourcePriceDate,
      storeType,
      price: perEdibleKg,
    });
    if (!typical) return invalidLookup(`Fant ingen pris for ${label} i Kassalapp.`);
    if (codes.length > 1) {
      const mismatch = sameItemProblem(counted, typical, codeOf, perEdibleKg);
      if (mismatch) return invalidLookup(mismatch);
      const stores = counted.map((row) => `${storeName(row)} «${row.productName}» ${row.nokPerKg}`);
      notes.push(`Butikkene prisen for ${label} er valgt blant (kr/kg): ${stores.join(", ")}.`);
    } else if (!isEan(label)) {
      notes.push(
        `«${typical.productName}» har ikke strekkode, så prisen gjelder bare ${storeName(typical)}.`,
      );
    }
    if (isExpiredPrice(typical.sourcePriceDate, input.retrievedAt)) {
      const tooOld = `Prisen for «${typical.productName}» (${label}) er fra ${dateOnly(typical.sourcePriceDate)}. Priser over ${MAX_PRICE_AGE_YEARS} år brukes ikke`;
      if (index === 0) {
        return invalidLookup(
          `${tooOld}. Velg en hovedvare med ferskere pris, eller la hullet stå.`,
        );
      }
      notes.push(`${tooOld}, så varen er utelatt fra «typisk spenn».`);
      continue;
    }
    typicalPerItem.push({
      ...typical,
      sourceStoreCount: new Set(counted.map((row) => row.store)).size,
    });
    if (outdated.length > 0) {
      const stores = outdated.map((row) => `${storeName(row)} (${dateOnly(row.sourcePriceDate)})`);
      notes.push(`Butikker med gammel pris teller ikke med for ${label}: ${stores.join(", ")}.`);
    }
    if (notGrocery.length > 0) {
      const stores = notGrocery.map((row) => `${storeName(row)} (${storeType(row)})`);
      notes.push(
        `Butikker utenfor dagligvare teller ikke med for ${label}, for varen har fersk pris i dagligvare: ${stores.join(", ")}.`,
      );
    }
    if (storeType(typical) !== "dagligvare") {
      notes.push(
        `Ingen dagligvarebutikk har en fersk, brukbar pris for ${label}. Prisen er fra ${storeName(typical)} (${storeType(typical)}) og kan avvike fra det folk vanligvis betaler; velg helst en vare med fersk pris i dagligvare.`,
      );
    }
    if (isOldPrice(typical.sourcePriceDate, input.retrievedAt)) {
      notes.push(
        `Ingen butikk har en fersk pris for ${label}. Prisen er fra ${dateOnly(typical.sourcePriceDate)} og justeres med SSBs prisindeks; velg helst en vare med ferskere pris.`,
      );
    }
  }
  const main = { ...typicalPerItem[0]! };
  const counted: PriceObservation[] = [typicalPerItem[0]!];
  const isOld = (row: PriceObservation) => isOldPrice(row.sourcePriceDate, input.retrievedAt);
  const comparable = typicalPerItem.slice(1);
  const bandRows = isOld(main) ? comparable : comparable.filter((row) => !isOld(row));
  for (const row of comparable.filter((candidate) => !bandRows.includes(candidate))) {
    notes.push(
      `Spennvaren «${row.productName}» (${row.ean ?? storeName(row)}) er utelatt fra «typisk spenn» fordi prisen er gammel.`,
    );
  }
  if (bandRows.length > 0) {
    const anchor = perEdibleKg(main);
    const band = computePriceBand([main, ...bandRows].map(perEdibleKg), anchor);
    const { lo, hi } = priceBandLimits(anchor);
    const keptInBand: PriceObservation[] = [];
    for (const row of bandRows) {
      const price = perEdibleKg(row);
      if (price >= lo && price <= hi) {
        keptInBand.push(row);
        continue;
      }
      notes.push(
        `Spennvaren «${row.productName}» (${row.ean ?? storeName(row)}, ${round2(price)} kr per spiselig kilo) er utelatt fra «typisk spenn» fordi prisen er under ${round2(lo)} eller over ${round2(hi)} (for langt fra hovedvaren).`,
      );
    }
    if (band) {
      counted.push(...keptInBand);
      const byPrice = [...counted].sort((a, b) => perEdibleKg(a) - perEdibleKg(b));
      const low = byPrice[0]!;
      const high = byPrice[byPrice.length - 1]!;
      main.nokPerKgLow = low.nokPerKg;
      main.nokPerKgHigh = high.nokPerKg;
      main.lowItemForm = bandItemForm(low);
      main.highItemForm = bandItemForm(high);
      main.bandSampleSize = band.sampleSize;
    } else {
      notes.push(
        "Ingen «typisk spenn» ble lagret: for få sammenlignbare varer var igjen etter at ytterpunkter ble utelatt. Prisen gjelder bare hovedvaren.",
      );
    }
  }
  if (input.ctx.readyStock) notes.push(READY_STOCK_NOTE);
  const { gap } = ediblePrice(main, input.edibleFraction);
  if (gap) notes.push(EDIBLE_PRICE_GAP_TEXT[gap]);
  return { ok: true, observation: main, notes, counted };
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** Bygger raden som lagres for en agents valg. */
export function agentPriceSnapshot(
  observation: PriceObservation,
  lookupKey: string,
  rationale: string,
  createdBy: string,
  searchTerm?: string,
): NewIngredientPriceSnapshot {
  return {
    ...observation,
    sourceRecordId: "src-kassalapp",
    origin: "agent",
    lookupKey,
    rationale,
    createdBy,
    ...(searchTerm !== undefined ? { searchTerm } : {}),
  };
}

/**
 * Er gjeldende prisversjon fortsatt nøyaktig agentens fylling (samme oppslag og begrunnelse)? Bare da
 * kan en underkjenning trekke den tilbake; ellers er den endret av andre og skal stå.
 */
export function isSameAgentPriceFill(
  current: IngredientPriceSnapshot | undefined,
  lookupKey: string,
  rationale: string,
): current is IngredientPriceSnapshot {
  return (
    current !== undefined &&
    current.origin === "agent" &&
    current.lookupKey === lookupKey.trim() &&
    storedPriceRationaleVariants(rationale).includes(current.rationale.trim())
  );
}

/** Kort, lesbar oppsummering av en lagret prisversjon, med eventuelle merknader til slutt. */
export function describePriceObservation(
  name: string,
  observation: PriceObservation,
  edibleFraction: number | undefined,
  notes: readonly string[] = [],
): string {
  const edible = ediblePrice(observation, edibleFraction);
  const band =
    edible.nokPerKgLow !== undefined && edible.nokPerKgHigh !== undefined
      ? ` (typisk ${round2(edible.nokPerKgLow)}–${round2(edible.nokPerKgHigh)}, ${observation.bandSampleSize} varer)`
      : "";
  const form = observation.itemForm ? `, ${PRICE_ITEM_FORM_LABELS[observation.itemForm]} vare` : "";
  const share =
    edible.nokPerKg !== observation.nokPerKg && edibleFraction !== undefined
      ? `, ${Math.round(edibleFraction * 100)} % spiselig`
      : "";
  const drained =
    observation.weightSource === "drained"
      ? " Regnet ut fra avrent vekt."
      : observation.weightSource === "drained_estimated"
        ? " Regnet ut fra anslått avrent vekt."
        : observation.weightSource === "drained_share"
          ? " Regnet ut fra vekten uten væske."
          : observation.weightSource === "other_store"
            ? " Pakningsstørrelsen er hentet fra andre butikker med samme strekkode."
            : "";
  const summary = `Pris for «${name}»: ${round2(edible.nokPerKg)} kr per spiselig kilo${band}, fra «${observation.productName}»${
    observation.store ? ` (${observation.store})` : ""
  } i Kassalapp (butikkpris ${observation.nokPerKg} kr/kg${form}${share}).${drained}`;
  return notes.length > 0 ? `${summary} Merk: ${notes.join(" ")}` : summary;
}

/** Om ingrediensen har en Kassalapp-pris: i bruk, for gammel til å brukes, eller ingen. */
export function kassalappPriceStatus(
  ingredientId: string,
  prices: Pick<PriceExpansion, "observationByIngredientId" | "storedByIngredientId">,
): "active" | "expired" | null {
  if (prices.observationByIngredientId.has(ingredientId)) return "active";
  return prices.storedByIngredientId.has(ingredientId) ? "expired" : null;
}

/**
 * Om en agent kan skrive en ny prisversjon. `fill` (fill_gap) bare når Kassalapp-prisen mangler eller er
 * for gammel; `update` (update_price) bare når det finnes en, så en agent aldri legger seg over en pris en
 * redaktør har lagt inn. `null` = lov.
 */
export function priceWriteBlocker(
  mode: "fill" | "update",
  current: ReturnType<typeof kassalappPriceStatus>,
): { ok: false; code: "already_covered" | "ineligible"; message: string } | null {
  if (mode === "fill" && current === "active") {
    return {
      ok: false,
      code: "already_covered",
      message: "Ingrediensen har allerede pris. Lever oppgaven som løst, eller bruk update_price.",
    };
  }
  if (mode === "update" && current === null) {
    return {
      ok: false,
      code: "ineligible",
      message:
        "Ingrediensen har ingen Kassalapp-pris å oppdatere. Et prishull fylles med fill_gap; en pris en redaktør har lagt inn, endres ikke av agenter.",
    };
  }
  return null;
}

/** Hva alderen gjør med prisen oppskriftene regner med, til agenten. */
function priceAgeNote(adjustment: PriceAdjustment | undefined): string | null {
  switch (adjustment?.kind) {
    case undefined:
      return null;
    case "adjusted":
      return `Oppskriftene regner med ${dateOnly(adjustment.priceDate)}-prisen justert med SSBs prisindeks for «${adjustment.groupLabel}» til ${adjustment.toMonth} (faktor ${adjustment.factor.toFixed(3)}). Den vises som «anslått».`;
    case "unadjusted":
      return adjustment.reason === "unknown_date"
        ? "Prisdatoen er ukjent, så prisen kan ikke justeres for prisstigning og brukes som den er."
        : "Prisen er gammel, men SSB har ingen prisindeks som dekker den, så den brukes som den er.";
    case "expired":
      return `Prisen er over ${MAX_PRICE_AGE_YEARS} år gammel og brukes ikke. Ingrediensen mangler pris.`;
  }
}

/**
 * Gjeldende pris slik get_ingredient viser den: butikkprisen som er lagret, og prisen per spiselig kilo som
 * oppskriftene regner med. Null når ingrediensen ikke har noen Kassalapp-pris.
 */
export function presentCurrentPrice(
  ingredientId: string,
  prices: PriceExpansion,
  snapshot: IngredientPriceSnapshot | undefined,
  edibleFraction: number | undefined,
): IngredientCurrentPrice | null {
  const stored = prices.storedByIngredientId.get(ingredientId);
  if (!stored) return null;
  const active = prices.observationByIngredientId.get(ingredientId);
  const items = priceItemsOf(stored, snapshot);
  const edible = ediblePrice(active ?? stored, edibleFraction);
  return {
    nokPerKg: stored.nokPerKg,
    nokPerKgLow: stored.nokPerKgLow ?? null,
    nokPerKgHigh: stored.nokPerKgHigh ?? null,
    bandSampleSize: stored.bandSampleSize ?? null,
    productName: stored.productName,
    store: stored.store ?? null,
    eans: items.flatMap((item) => item.codes).filter(isEan),
    lookupKey: formatPriceLookupKey(items),
    edibleFraction: edibleFraction ?? null,
    nokPerEdibleKg: active ? round2(edible.nokPerKg) : null,
    edibleNote: edible.gap ? EDIBLE_PRICE_GAP_TEXT[edible.gap] : null,
    ageNote: priceAgeNote(prices.adjustmentByIngredientId.get(ingredientId)),
    packageWeight: stored.packageWeight,
    packageUnit: stored.packageUnit,
    weightSource: stored.weightSource,
    priceDate: stored.sourcePriceDate ?? null,
    storeCount: stored.sourceStoreCount ?? null,
    retrievedAt: stored.retrievedAt,
    searchTerm: snapshot?.searchTerm ?? null,
    origin: snapshot ? "database" : "snapshot",
  };
}

/** Ingrediens-id-ene der strekkoden inngår i gjeldende pris (hovedvare eller spennvare). */
export function ingredientIdsForBarcode(
  ean: string,
  observations: ReadonlyMap<string, PriceObservation>,
  snapshots: ReadonlyMap<string, IngredientPriceSnapshot>,
): string[] {
  const ids: string[] = [];
  for (const [ingredientId, observation] of observations) {
    const items = priceItemsOf(observation, snapshots.get(ingredientId));
    if (items.some((item) => item.codes.includes(ean))) ids.push(ingredientId);
  }
  return ids;
}
