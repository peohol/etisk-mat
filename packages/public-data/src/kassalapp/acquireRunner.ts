/**
 * Gjenbrukbar kjerne for PRIS-innhentingen fra Kassalapp (ADR 0090), i samme ånd som ernærings-/
 * miljø-runnerne (`runNutritionAcquire`, `runEnvironmentAcquire`): én funksjon som matcher ett
 * representativt produkt for en ingrediens, regner om til NOK/kg, og skriver en snapshot-rad til
 * prisliste-fixturen. Den brukes både av batch-/CLI-skriptene og av auto-innhentingen
 * (`acquire-gaps` i apps/worker) som et BEST-EFFORT-steg.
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
  currentPriceNok,
  productsByEan,
  readApiToken,
  searchProducts,
  type KassalappClientOptions,
  type KassalappProduct,
} from "./api";
import { productToPricePerKg, resolveProductWeight, type PricePerKgContext } from "./price";
import { KASSALAPP_INGREDIENT_MAP, type KassalappIngredientMapping } from "./ingredientMap";
import { KassalappPriceSelection, type KassalappPriceSelectionRow } from "./priceList";
import { KASSALAPP_PRICE_DENYLIST } from "./priceDenylist";
import { uncuratedNameSearchExcludes } from "./nameSearchExclusions";
import { computePriceBand } from "./priceBand";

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
  /** Fant ingen konverterbar pris (ingen treff / mangler vekt-enhet / mangler tetthet-stykk). */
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
  /** NOK/kg ved `acquired`/`already_present` (hovedtallet – laveste representative hverdagsvare). */
  nokPerKg?: number;
  /** Nedre «typisk» kr/kg (trimmet bånd fra sammenlignbare hverdagsvarer), når et bånd finnes. */
  nokPerKgLow?: number;
  /** Øvre «typisk» kr/kg, når et bånd finnes. */
  nokPerKgHigh?: number;
  /** Antall sammenlignbare varer båndet bygger på, når et bånd finnes. */
  bandSampleSize?: number;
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
  /**
   * Søkenavn brukt KUN når ingrediensen ikke står i den kuraterte mappingen (fallback-søk). Kan
   * utelates – da forsøkes bare den kuraterte mappingen, og ukjente ingredienser gir «no_match».
   */
  name?: string;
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
   * ingrediens-id; en oppføring her foretrekkes (EAN-oppslag) framfor navne-søket.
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
  const rw = resolveProductWeight({
    weight: product.weight,
    weightUnit: product.weight_unit,
    name: product.name,
  });
  if (!rw) return undefined;
  const price = productToPricePerKg(
    { currentPrice: currentPriceNok(product), weight: rw.weight, weightUnit: rw.unit },
    ctx,
  );
  if (!price.ok) return undefined;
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
    retrievedAt,
  };
}

/**
 * Henter pris for ÉN ingrediens fra Kassalapp og skriver en snapshot-rad. Kaster ALDRI – enhver
 * mangel/feil returneres som en status (best-effort, ADR 0090/0089). Strategi (samme som batch-
 * skriptet): finnes ingrediensen i den kuraterte mappingen brukes det pinnede EAN-oppslaget (med
 * navne-søk som reserve); ellers et rent navne-søk. Av de konverterbare treffene velges
 * DETERMINISTISK den laveste gyldige NOK/kg som hovedtall (beste tilgjengelige pris).
 *
 * «Typisk spenn» (ADR 0080): for det ukuraterte navne-søket – der treffene ER sammenlignbare
 * HVERDAGSvarer (samme brede søk, økologisk/premium/bearbeidet allerede luket av
 * `uncuratedNameSearchExcludes`) – bygges i tillegg et trimmet kr/kg-bånd fra NETTOPP DE PRODUKTENE
 * vi allerede hentet (`computePriceBand`, forankret i hovedtallet). Ingen ekstra nettverkskall. Slik
 * refererer også gap-fyll-/auto-innhentingen (ADR 0090/0147) et spenn med Kassalapp som kilde – ikke
 * bare ett enkeltprodukt. Den kuraterte mappingens EAN-oppslag gir bare samme produkt per butikk (ikke
 * et vareutvalg), så der overlates det rikere båndet fortsatt til batch-skriptet.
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

  const candidates: KassalappPriceSelectionRow[] = [];
  // kr/kg for de sammenlignbare hverdagsvarene «typisk spenn» skal bygge på. Settes KUN for det
  // ukuraterte navne-søket, der treffene faktisk er ulike varer (ikke samme EAN per butikk).
  let bandValues: number[] | undefined;
  try {
    if (mapping) {
      // 1) Pinnet EAN – stabil produktidentitet, flere butikker.
      for (const product of await productsByEan(mapping.ean, client)) {
        const row = kassalappProductToObservation(ingredientId, mapping.ean, product, ctx, retrievedAt);
        if (row) candidates.push(row);
      }
      // 2) Reserve: navne-søk filtrert på `match`, kun hvis EAN-oppslaget ikke ga noe konverterbart.
      if (candidates.length === 0) {
        const needle = mapping.match.toLowerCase();
        for (const product of await searchProducts(mapping.search, client)) {
          if (!product.name.toLowerCase().includes(needle)) continue;
          const row = kassalappProductToObservation(ingredientId, mapping.ean, product, ctx, retrievedAt);
          if (row) candidates.push(row);
        }
      }
    } else if (opts.name && opts.name.trim().length > 0) {
      // Ukjent ingrediens (ikke i mappingen): rent navne-søk, ingen EAN. Søket er ufiltrert av
      // natur, så de kuraterte unntakene (Fase A-funn #6) luker falske sammensetninger («erter» ⊂
      // «Kikerter») og ikke-representative produkter (bearbeidet/premium/barnemat) FØR prisvalget –
      // uten å røre lovlig sammensetnings-matching («melk» → «Lettmelk»). Heller ærlig `no_match`
      // enn en feil pris (prinsipp 9).
      const excludes = uncuratedNameSearchExcludes(opts.name);
      for (const product of await searchProducts(opts.name, client)) {
        const productName = product.name.toLowerCase();
        if (excludes.some((marker) => productName.includes(marker))) continue;
        const row = kassalappProductToObservation(ingredientId, undefined, product, ctx, retrievedAt);
        if (row) candidates.push(row);
      }
      // Alle de konverterbare, hverdagsvare-filtrerte treffene er grunnlaget for «typisk spenn».
      bandValues = candidates.map((row) => row.nokPerKg);
    }
  } catch (error) {
    // Nettverks-/API-feil (401, 429, host not in allowlist, …): skadefritt hopp.
    return {
      status: "error",
      ingredientId,
      message: `Pris kunne ikke hentes for ${ingredientId}: ${error instanceof Error ? error.message : String(error)} (best-effort hopp).`,
    };
  }

  if (candidates.length === 0) {
    return {
      status: "no_match",
      ingredientId,
      message: mapping
        ? `Ingen konverterbar pris for ${ingredientId} (EAN ${mapping.ean}/«${mapping.search}»).`
        : `Ingen prismapping/treff for ${ingredientId}${opts.name ? ` («${opts.name}»)` : ""}.`,
    };
  }

  // Deterministisk: laveste gyldige NOK/kg (beste tilgjengelige pris) som hovedtall. Kloner raden så en
  // ev. bånd-berikelse under ikke muterer et delt objekt.
  candidates.sort((a, b) => a.nokPerKg - b.nokPerKg);
  const best: KassalappPriceSelectionRow = { ...candidates[0]! };

  // «Typisk spenn» (ADR 0080): trimmet bånd fra de sammenlignbare hverdagsvarene vi allerede hentet
  // (kun det ukuraterte navne-søket). Forankret i hovedtallet; for tynt grunnlag ⇒ intet bånd.
  if (bandValues && bandValues.length > 0) {
    const band = computePriceBand(bandValues, best.nokPerKg);
    if (band) {
      best.nokPerKgLow = band.low;
      best.nokPerKgHigh = band.high;
      best.bandSampleSize = band.sampleSize;
    }
  }

  if (!opts.dryRun) {
    const next = existing.filter((r) => r.ingredientId !== ingredientId);
    next.push(best);
    next.sort((a, b) => a.ingredientId.localeCompare(b.ingredientId));
    KassalappPriceSelection.parse(next); // revalider før skriving
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  }

  const bandNote =
    best.nokPerKgLow !== undefined && best.nokPerKgHigh !== undefined
      ? ` (typisk ${best.nokPerKgLow}–${best.nokPerKgHigh} kr/kg, n=${best.bandSampleSize})`
      : "";
  return {
    status: "acquired",
    ingredientId,
    nokPerKg: best.nokPerKg,
    ...(best.nokPerKgLow !== undefined ? { nokPerKgLow: best.nokPerKgLow } : {}),
    ...(best.nokPerKgHigh !== undefined ? { nokPerKgHigh: best.nokPerKgHigh } : {}),
    ...(best.bandSampleSize !== undefined ? { bandSampleSize: best.bandSampleSize } : {}),
    productName: best.productName,
    store: best.store ?? undefined,
    message: `Pris: ${ingredientId} → ${best.nokPerKg} kr/kg${bandNote} (${best.store ?? "?"}; ${best.productName}).`,
  };
}
