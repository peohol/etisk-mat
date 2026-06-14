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

const USER_AGENT = "etisk-mat/0.1 (kildebelagt oppskriftsplattform; price-import; +https://www.etiskmat.no)";

/** Lett-validert produkt – bare feltene vi bruker; `passthrough` beholder resten. */
export const KassalappProduct = z
  .object({
    id: z.number().optional(),
    name: z.string().min(1),
    brand: z.string().nullable().optional(),
    vendor: z.string().nullable().optional(),
    ean: z.string().nullable().optional(),
    url: z.string().optional(),
    current_price: z.number().nullable().optional(),
    current_unit_price: z.number().nullable().optional(),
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
  if (!response.ok) {
    const hint = response.status === 401 ? " (401 = manglende/ugyldig API-nøkkel)" : "";
    throw new Error(`Kassalapp-API-et (${url}) svarte ${response.status} ${response.statusText}${hint}.`);
  }
  return response.json();
}

/** Plukker ut produkt-lista fra et `{ data: [...] }`- eller `{ data: {...} }`-svar, lett-validert. */
function parseProducts(json: unknown): KassalappProduct[] {
  const data = (json as { data?: unknown })?.data;
  const raw = Array.isArray(data) ? data : data !== undefined ? [data] : [];
  const products: KassalappProduct[] = [];
  for (const item of raw) {
    const parsed = KassalappProduct.safeParse(item);
    if (parsed.success) products.push(parsed.data);
  }
  return products;
}

/** Søker etter produkter på navn. Returnerer lett-validerte produkter (ufullstendige hoppes over). */
export async function searchProducts(query: string, options: KassalappClientOptions = {}): Promise<KassalappProduct[]> {
  const json = await getJson(`products?search=${encodeURIComponent(query)}`, options);
  return parseProducts(json);
}

/** Henter produkter for en strekkode (EAN). Kan gi flere (én per butikk). */
export async function productsByEan(ean: string, options: KassalappClientOptions = {}): Promise<KassalappProduct[]> {
  const json = await getJson(`products/ean/${encodeURIComponent(ean)}`, options);
  return parseProducts(json);
}
