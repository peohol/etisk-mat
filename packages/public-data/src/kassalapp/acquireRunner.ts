/**
 * Gjenbrukbar kjerne for PRIS-innhentingen fra Kassalapp (ADR 0090), i samme ånd som ernærings-/
 * miljø-runnerne (`runNutritionAcquire`, `runEnvironmentAcquire`): én funksjon som matcher ett
 * representativt produkt for en ingrediens, regner om til NOK/kg, og skriver en snapshot-rad til
 * prisliste-fixturen. Den brukes både av batch-/CLI-skriptene og av auto-innhentingen
 * (`acquire-gaps` i apps/worker) som et BEST-EFFORT-steg.
 *
 * BARE KURATERTE VARER: en pris lagres automatisk bare for en vare noen har valgt (pinnet strekkode i
 * `KASSALAPP_INGREDIENT_MAP`). Et søk på ingrediensnavnet sier ikke at varen ER ingrediensen («tomat» ga
 * barnemat, «melk» soyadessert), så uten kuratert vare står prisen som et synlig hull til en agent velger
 * vare med `fill_gap` og en uavhengig kontrollør ser den.
 *
 * BEST-EFFORT (ADR 0089): pris er IKKE en del av fullstendighets-gaten. Mangler nøkkel/egress, finnes
 * ingen produkt-treff, eller feiler nettverket – da hopper vi skadefritt over (status forklarer hvorfor)
 * og skriver INGENTING. Vi fabrikkerer aldri priser.
 *
 * Nettverk skjer KUN via det injiserte/standard `fetch` (api.ts). Tetthet/gram-per-stykk hentes IKKE
 * her (ingen matvaretabellen-avhengighet i runtime) – de injiseres av kalleren (én kilde til sannhet:
 * Matvaretabellen-ingrediensen). Uten dem kan volum-/stykkvarer ikke regnes om, og vi hopper over.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  currentPriceDate,
  currentPriceNok,
  productsByEan,
  readApiToken,
  type KassalappClientOptions,
  type KassalappProduct,
} from "./api";
import { productPricePerKg, withSharedPackageSize, type PricePerKgContext } from "./price";
import { KASSALAPP_INGREDIENT_MAP, type KassalappIngredientMapping } from "./ingredientMap";
import { KassalappPriceSelection, type KassalappPriceSelectionRow } from "./priceList";
import { KASSALAPP_PRICE_DENYLIST } from "./priceDenylist";
import { selectCountedOffers, storeTypeOf } from "./storeType";

const DEFAULT_FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const SELECTION_FILE = "kassalapp-price-selection.json";

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Den kuraterte mappingen slått opp på ingrediens-id (for rask vakt + oppslag). */
const MAPPING_BY_INGREDIENT_ID: ReadonlyMap<string, KassalappIngredientMapping> = new Map(
  KASSALAPP_INGREDIENT_MAP.map((m) => [m.ingredientId, m] as const),
);

export type PriceAcquireStatus =
  /** Pris hentet og rad skrevet (eller ville blitt skrevet i dry-run). */
  | "acquired"
  /** Ingrediensen hadde allerede en prisrad i snapshotet – ingenting skrevet. */
  | "already_present"
  /** Ingrediensen har ingen kuratert vare – prisen står som hull til en agent velger vare. */
  | "no_curated_product"
  /** Den kuraterte varen ga ingen konverterbar pris (ingen treff / mangler vekt-enhet / tetthet-stykk). */
  | "no_match"
  /** Ingen API-nøkkel i miljøet – best-effort hopp (ingen nettverkskall). */
  | "no_token"
  /** Ingrediensen står på prisdenylisten (f.eks. vann, ADR 0139) – bevisst utelatt, ingen nettverkskall. */
  | "denied"
  /** Et nettverks-/API-kall feilet – best-effort hopp (skadefritt). */
  | "error";

export interface PriceAcquireResult {
  status: PriceAcquireStatus;
  ingredientId: string;
  /** NOK/kg ved `acquired`/`already_present` (laveste butikkpris for den kuraterte varen). */
  nokPerKg?: number;
  /** Det valgte produktets navn (for rapporten), ved treff. */
  productName?: string;
  /** Butikk (for rapporten), ved treff. */
  store?: string;
  /** Kort, brukervennlig forklaring (norsk). */
  message: string;
}

export interface PriceAcquireOptions {
  /** Ingrediensen prisen skal hentes for (Matvaretabellen-id, f.eks. ing-mvt-melk). */
  ingredientId: string;
  /** Tetthet (g/ml = kg/l) for volum→masse, fra Matvaretabellen-ingrediensen. */
  densityGramPerMl?: number;
  /** Gram per stykk for stykk→masse, fra Matvaretabellen-ingrediensen. */
  gramPerPiece?: number;
  /** Eksplisitt API-nøkkel (test). Default: leses fra miljøet (KASSALAPP_API_TOKEN). */
  apiToken?: string;
  /** Injiserbar fetch (test). Default: global fetch. */
  fetchImpl?: typeof fetch;
  /** Overstyr API-basen (test). */
  base?: string;
  /** Miljø-kilde (test). Default: process.env. */
  env?: NodeJS.ProcessEnv;
  /** Ikke skriv noe – rapporter bare hva som ville skjedd. */
  dryRun?: boolean;
  /** Fixtures-katalog (test/override). Default: pakkens egen. */
  fixturesDir?: string;
  /** Hentetidspunkt (ISO). Default: now. */
  retrievedAt?: string;
  /**
   * Overstyr den kuraterte mappingen (test). Default: `KASSALAPP_INGREDIENT_MAP`. Slås opp på
   * ingrediens-id; uten oppføring hentes ingen pris.
   */
  mapping?: readonly KassalappIngredientMapping[];
}

/** Leser prislista FRISKT fra disk (så flere ingredienser hentet i SAMME prosess ser hverandre). */
function readSelection(path: string): KassalappPriceSelectionRow[] {
  if (!existsSync(path)) return [];
  return KassalappPriceSelection.parse(JSON.parse(readFileSync(path, "utf8")));
}

/**
 * Regner ett produkt om til en kandidat-rad (NOK/kg), eller undefined hvis det ikke lar seg gjøre.
 * Eksportert så agentflyten (ADR 0177) regner ut pris med nøyaktig samme kode som innhentingen.
 */
export function kassalappProductToObservation(
  ingredientId: string,
  fallbackEan: string | undefined,
  product: KassalappProduct,
  ctx: PricePerKgContext,
  retrievedAt: string,
): KassalappPriceSelectionRow | undefined {
  const price = productPricePerKg({ ...product, currentPrice: currentPriceNok(product) }, ctx);
  if (!price.ok) return undefined;
  const rw = price.package;
  return {
    ingredientId,
    ean: product.ean ?? fallbackEan ?? null,
    productName: product.name,
    store: product.store?.name ?? null,
    nokPerKg: round2(price.nokPerKg),
    currency: "NOK",
    sourcePrice: currentPriceNok(product) ?? null,
    packageWeight: rw.weight,
    packageUnit: rw.unit,
    weightSource: rw.source,
    basis: price.basis,
    url: product.url?.trim() || null,
    sourcePriceDate: currentPriceDate(product),
    retrievedAt,
  };
}

/**
 * Laveste gyldige NOK/kg for den kuraterte varen, blant butikkene som teller med (`selectCountedOffers`:
 * fersk pris, så dagligvare). `undefined` når ingen butikk har en konverterbar pris. Felles for
 * `runPriceAcquire` og batch-skriptet, så de velger likt.
 */
export function bestCuratedPrice(
  { ingredientId, ean }: Pick<KassalappIngredientMapping, "ingredientId" | "ean">,
  products: readonly KassalappProduct[],
  ctx: PricePerKgContext,
  retrievedAt: string,
): KassalappPriceSelectionRow | undefined {
  const candidates = withSharedPackageSize(ean, [...products]).flatMap((product) => {
    const row = kassalappProductToObservation(ingredientId, ean, product, ctx, retrievedAt);
    return row ? [{ row, storeType: storeTypeOf(product) }] : [];
  });
  const { counted } = selectCountedOffers(candidates, {
    priceDate: ({ row }) => row.sourcePriceDate,
    storeType: ({ storeType }) => storeType,
    now: retrievedAt,
  });
  return counted.map(({ row }) => row).sort((a, b) => a.nokPerKg - b.nokPerKg)[0];
}

/**
 * Henter pris for ÉN ingrediens fra Kassalapp og skriver en snapshot-rad. Kaster ALDRI – enhver
 * mangel/feil returneres som en status (best-effort, ADR 0090/0089). Prisen hentes bare for den
 * kuraterte varen (pinnet EAN-oppslag). Av butikkene som teller med (`bestCuratedPrice`)
 * velges DETERMINISTISK den laveste gyldige NOK/kg. Oppslaget gir samme produkt per butikk (ikke et vareutvalg), så «typisk spenn»
 * (ADR 0080) overlates til batch-skriptet og til agentens valg av sammenlignbare varer.
 */
export async function runPriceAcquire(opts: PriceAcquireOptions): Promise<PriceAcquireResult> {
  const { ingredientId } = opts;
  // Prisdenyliste (ADR 0139): vann o.l. prises aldri – bevisst utelatt FØR token/nettverk, så ingen
  // kaller (heller ikke auto-innhentingens navne-søk) får en feilaktig flaskevannspris.
  if (KASSALAPP_PRICE_DENYLIST.has(ingredientId)) {
    return {
      status: "denied",
      ingredientId,
      message: `${ingredientId} prises ikke fra Kassalapp (springvann er gratis; flaskevann er ikke en representativ råvarepris).`,
    };
  }
  const token = opts.apiToken ?? readApiToken(opts.env);
  if (token === undefined) {
    return {
      status: "no_token",
      ingredientId,
      message: `Ingen Kassalapp-nøkkel (${"KASSALAPP_API_TOKEN"}) – pris hoppet over (best-effort).`,
    };
  }

  const fixturesDir = opts.fixturesDir ?? DEFAULT_FIXTURES;
  const path = join(fixturesDir, SELECTION_FILE);
  const existing = readSelection(path);
  const already = existing.find((r) => r.ingredientId === ingredientId);
  if (already) {
    return {
      status: "already_present",
      ingredientId,
      nokPerKg: already.nokPerKg,
      productName: already.productName,
      store: already.store ?? undefined,
      message: `${ingredientId} har allerede en prisrad (${already.nokPerKg} kr/kg).`,
    };
  }

  const mapping = (opts.mapping ?? Array.from(MAPPING_BY_INGREDIENT_ID.values())).find(
    (m) => m.ingredientId === ingredientId,
  );
  if (!mapping) {
    return {
      status: "no_curated_product",
      ingredientId,
      message: `${ingredientId} har ingen kuratert vare – prisen står som hull til en agent velger vare med fill_gap.`,
    };
  }
  const ctx: PricePerKgContext = {
    ...(opts.densityGramPerMl !== undefined ? { densityGramPerMl: opts.densityGramPerMl } : {}),
    ...(opts.gramPerPiece !== undefined ? { gramPerPiece: opts.gramPerPiece } : {}),
  };
  const retrievedAt = opts.retrievedAt ?? new Date().toISOString();
  const client: KassalappClientOptions = {
    apiToken: token,
    ...(opts.fetchImpl ? { fetchImpl: opts.fetchImpl } : {}),
    ...(opts.base ? { base: opts.base } : {}),
  };

  let best: KassalappPriceSelectionRow | undefined;
  try {
    best = bestCuratedPrice(mapping, await productsByEan(mapping.ean, client), ctx, retrievedAt);
  } catch (error) {
    // Nettverks-/API-feil (401, 429, host not in allowlist, …): skadefritt hopp.
    return {
      status: "error",
      ingredientId,
      message: `Pris kunne ikke hentes for ${ingredientId}: ${error instanceof Error ? error.message : String(error)} (best-effort hopp).`,
    };
  }

  if (!best) {
    return {
      status: "no_match",
      ingredientId,
      message: `Ingen konverterbar pris for ${ingredientId} (EAN ${mapping.ean}).`,
    };
  }

  if (!opts.dryRun) {
    const next = existing.filter((r) => r.ingredientId !== ingredientId);
    next.push(best);
    next.sort((a, b) => a.ingredientId.localeCompare(b.ingredientId));
    KassalappPriceSelection.parse(next); // revalider før skriving
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  }

  return {
    status: "acquired",
    ingredientId,
    nokPerKg: best.nokPerKg,
    productName: best.productName,
    store: best.store ?? undefined,
    message: `Pris: ${ingredientId} → ${best.nokPerKg} kr/kg (${best.store ?? "?"}; ${best.productName}).`,
  };
}
