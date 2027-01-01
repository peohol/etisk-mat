import { z } from "zod";

/**
 * Tynt klientlag mot Kassalapps dagligvare-/pris-API (kassal.app). Dette er det ENESTE laget som gjør
 * et nettverkskall for pris – omregning (price.ts) og bevisbygging (evidence.ts) er rene/offline.
 *
 * Kassalapp er menneskelig godkjent (repo-eier) som kilde for `price` (kilde-id `src-kassalapp`).
 * ⚠️ To forutsetninger som er REPO-EIER-/MILJØ-handlinger (utenfor repoet):
 *   1. `kassal.app` må ligge i kjøremiljøets egress-allowlist (ellers svares «host not in allowlist»).
 *   2. En API-nøkkel må settes i miljøet (`KASSALAPP_API_TOKEN`) – Bearer-token, en hemmelighet som
 *      ALDRI committes (CLAUDE.md). Gratis-tilgangen er tiltenkt hobby-/ikke-kommersiell bruk.
 * Uten nøkkel kaster vi en forklarende feil og gjør INGEN kall – vi fabrikkerer aldri priser.
 */

export const KASSALAPP_API_BASE = "https://kassal.app/api/v1";
export const KASSALAPP_KEY_ENV = "KASSALAPP_API_TOKEN";

const USER_AGENT =
  "etisk-mat/0.1 (kildebelagt oppskriftsplattform; price-import; +https://www.etiskmat.no)";

/**
 * Pris kan komme som et flatt tall ELLER som et objekt `{ price: <tall> }` (Kassalapp dokumenterer
 * sistnevnte for bl.a. EAN-oppslag). Vi godtar begge og henter ut tallet med `currentPriceNok`.
 */
const PriceValue = z.union([
  z.number(),
  z.object({ price: z.number(), date: z.string().nullable().optional().catch(null) }).passthrough(),
]);

/** Lett-validert produkt – bare feltene vi bruker; `passthrough` beholder resten. */
export const KassalappProduct = z
  .object({
    id: z.number().optional(),
    name: z.string().min(1),
    brand: z.string().nullable().optional(),
    vendor: z.string().nullable().optional(),
    ean: z.string().nullable().optional(),
    /** Varebeskrivelsen; kan oppgi avrent vekt for varer i lake/olje. */
    description: z.string().nullable().optional(),
    /** Ingredienslisten slik produsenten oppgir den. Mangler for mange varer. */
    ingredients: z.string().nullable().optional().catch(null),
    url: z.string().optional(),
    /** Kassalapps varekategorier fra bred til smal. Mangler for mange varer, og er iblant feil. */
    category: z
      .array(z.object({ name: z.string() }).passthrough())
      .nullable()
      .optional()
      .catch(null),
    /** Merkeordninger på varen (Debio, Nyt Norge …). Mangler i oppslag på strekkode. */
    labels: z
      .array(z.object({ name: z.string() }).passthrough())
      .nullable()
      .optional()
      .catch(null),
    current_price: PriceValue.nullable().optional(),
    current_unit_price: PriceValue.nullable().optional(),
    /** Når Kassalapp så prisen i butikken. Finnes også i søkesvar, der `current_price` er uten dato. */
    price_history: z
      .array(z.object({ date: z.string().nullable().optional() }).passthrough())
      .nullable()
      .optional()
      .catch(null),
    weight: z.number().nullable().optional(),
    weight_unit: z.string().nullable().optional(),
    store: z
      .object({ name: z.string().optional(), code: z.string().optional() })
      .passthrough()
      .nullable()
      .optional(),
  })
  .passthrough();
export type KassalappProduct = z.infer<typeof KassalappProduct>;

/** Henter pakkeprisen som et tall, uansett om `current_price` er et tall eller `{ price }`. */
export function currentPriceNok(
  product: Pick<KassalappProduct, "current_price">,
): number | undefined {
  const cp = product.current_price;
  if (cp === undefined || cp === null) return undefined;
  return typeof cp === "number" ? cp : cp.price;
}

/**
 * Når Kassalapp sist så prisen i butikken (ISO), eller `null` når datoen mangler eller er uleselig. Kassalapp
 * registrerer prisen på nytt også når den er uendret, så en gammel dato betyr at butikken ikke lenger følges.
 */
export function currentPriceDate(
  product: Pick<KassalappProduct, "current_price" | "price_history">,
): string | null {
  const cp = product.current_price;
  const own = typeof cp === "object" && cp !== null ? cp.date : undefined;
  const dates = own ? [own] : (product.price_history ?? []).map((entry) => entry.date);
  const times = dates.map((date) => Date.parse(date ?? "")).filter(Number.isFinite);
  return times.length > 0 ? new Date(Math.max(...times)).toISOString() : null;
}

/** Kastes når API-nøkkelen mangler – med en klar oppskrift på hva repo-eier må gjøre. */
export class MissingKassalappKeyError extends Error {
  constructor() {
    super(
      `Mangler API-nøkkel for Kassalapp. Sett miljøvariabelen ${KASSALAPP_KEY_ENV} (Bearer-token fra ` +
        "https://kassal.app – gratis-tilgangen er tiltenkt hobbybruk). Nøkkelen er en hemmelighet og " +
        "skal ALDRI committes – legg den i .env lokalt og som GitHub-secret. I tillegg må kassal.app " +
        "ligge i kjøremiljøets egress-allowlist. Ingen priser hentes uten dette.",
    );
    this.name = "MissingKassalappKeyError";
  }
}

/** Kastes når Kassalapp avviser kallet fordi kvoten per minutt er brukt opp (429). */
export class KassalappRateLimitError extends Error {
  constructor(readonly retryAfterSeconds: number) {
    super(`Kassalapp svarte 429 (for mange kall). Prøv igjen om ${retryAfterSeconds} sekunder.`);
    this.name = "KassalappRateLimitError";
  }
}

/** Kvoten gjelder per minutt, så et helt minutt er trygt når svaret ikke sier hvor lenge man må vente. */
const DEFAULT_RETRY_AFTER_SECONDS = 60;

function retryAfterSeconds(response: Response): number {
  const seconds = Number(response.headers.get("Retry-After") ?? NaN);
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : DEFAULT_RETRY_AFTER_SECONDS;
}

/** Leser API-nøkkelen fra miljøet. Returnerer `undefined` hvis den ikke er satt. */
export function readApiToken(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const value = env[KASSALAPP_KEY_ENV]?.trim();
  return value !== undefined && value.length > 0 ? value : undefined;
}

export interface KassalappClientOptions {
  /** Eksplisitt nøkkel (test). Default: leses fra miljøet. */
  apiToken?: string;
  /** Injiserbar fetch (test). Default: global fetch. */
  fetchImpl?: typeof fetch;
  /** Overstyr basen (test). Default: produksjon. */
  base?: string;
  /** Miljø-kilde (test). Default: process.env. */
  env?: NodeJS.ProcessEnv;
}

async function getJson(path: string, options: KassalappClientOptions): Promise<unknown> {
  const token = options.apiToken ?? readApiToken(options.env);
  if (token === undefined) {
    throw new MissingKassalappKeyError();
  }
  const base = (options.base ?? KASSALAPP_API_BASE).replace(/\/$/, "");
  const url = `${base}/${path.replace(/^\//, "")}`;
  const doFetch = options.fetchImpl ?? fetch;
  const response = await doFetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    },
  });
  if (response.status === 404) return null; // Ingen slik vare; gir en tom produktliste.
  if (response.status === 429) throw new KassalappRateLimitError(retryAfterSeconds(response));
  if (!response.ok) {
    const hint = response.status === 401 ? " (401 = manglende/ugyldig API-nøkkel)" : "";
    throw new Error(
      `Kassalapp-API-et (${url}) svarte ${response.status} ${response.statusText}${hint}.`,
    );
  }
  return response.json();
}

/**
 * Plukker ut produkt-lista fra de ulike svarformene, lett-validert:
 *  - søk:        `{ data: [ <produkt>, ... ] }`
 *  - EAN-oppslag: `{ data: { ean, products: [ <produkt>, ... ] } }`
 *  - enkeltprodukt: `{ data: <produkt> }`
 * Ufullstendige oppføringer hoppes over (safeParse).
 */
function parseProducts(json: unknown): KassalappProduct[] {
  const data = (json as { data?: unknown })?.data;
  let raw: unknown[];
  if (Array.isArray(data)) {
    raw = data;
  } else if (
    data !== null &&
    typeof data === "object" &&
    Array.isArray((data as { products?: unknown }).products)
  ) {
    raw = (data as { products: unknown[] }).products;
  } else if (data !== undefined && data !== null) {
    raw = [data];
  } else {
    raw = [];
  }
  const products: KassalappProduct[] = [];
  for (const item of raw) {
    const parsed = KassalappProduct.safeParse(item);
    if (parsed.success) products.push(parsed.data);
  }
  return products;
}

/** Flest treff Kassalapp gir i ett kall (standarden er bare 10). */
export const KASSALAPP_MAX_PAGE_SIZE = 100;

/** Korteste kategorinavn Kassalapp kan avgrense et søk på. */
export const KASSALAPP_CATEGORY_MIN_LENGTH = 3;

export interface KassalappSearchPage {
  products: KassalappProduct[];
  /** Kassalapp har flere treff enn de som ble hentet. Kilden oppgir ikke hvor mange. */
  hasMore: boolean;
}

/**
 * Søker etter produkter på navn, eventuelt avgrenset til varekategorier som inneholder `category`.
 * Kassalapp sorterer ikke treffene etter relevans, så vi henter så mange som mulig i ett kall og ber om
 * bare varer med pris. Varer uten kode er med bare når `includeWithoutCode` er satt. Ufullstendige
 * produkter hoppes over.
 */
export async function searchProductPage(
  query: string,
  options: KassalappClientOptions & { category?: string; includeWithoutCode?: boolean } = {},
): Promise<KassalappSearchPage> {
  const params = new URLSearchParams({
    search: query,
    size: String(KASSALAPP_MAX_PAGE_SIZE),
    ...(options.includeWithoutCode ? {} : { exclude_without_ean: "1" }),
    price_min: "0.01",
    ...(options.category ? { category: options.category } : {}),
  });
  const json = await getJson(`products?${params.toString()}`, options);
  const next = (json as { links?: { next?: unknown } | null } | null)?.links?.next;
  return { products: parseProducts(json), hasMore: typeof next === "string" };
}

/** Som `searchProductPage`, men bare produktene. */
export async function searchProducts(
  query: string,
  options: KassalappClientOptions = {},
): Promise<KassalappProduct[]> {
  return (await searchProductPage(query, options)).products;
}

/**
 * Henter produkter for en strekkode (EAN). Kan gi flere (én per butikk). Svaret har strekkoden bare øverst,
 * så hver rad får den det ble søkt på. Da kan radene brukes på samme måte som treffene i et søk (#810).
 */
export async function productsByEan(
  ean: string,
  options: KassalappClientOptions = {},
): Promise<KassalappProduct[]> {
  const json = await getJson(`products/ean/${encodeURIComponent(ean)}`, options);
  return parseProducts(json).map((product) => ({ ...product, ean: product.ean ?? ean }));
}

/** Henter ett produkt i én butikk på Kassalapps egen id, eller undefined når det ikke finnes. */
export async function productById(
  id: number,
  options: KassalappClientOptions = {},
): Promise<KassalappProduct | undefined> {
  return parseProducts(await getJson(`products/id/${id}`, options))[0];
}
