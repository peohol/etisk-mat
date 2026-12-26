import { z } from "zod";
import { MATVARETABELLEN_FOODS_ENDPOINT, MATVARETABELLEN_SOURCES_ENDPOINT } from "./sourceInfo";

/**
 * Tynt klientlag mot Matvaretabellens åpne API (ADR 0073). Dette er det ENESTE laget som gjør et
 * nettverkskall – matching, mapping og snapshot er rene/offline (testbare). Kilden er menneskelig
 * godkjent KUN for nutrition (ADR 0051); vi henter strukturerte fakta, ikke prosa/bilder, og
 * snapshotter resultatet for reproduserbarhet. Ingen fri crawling.
 */

/** Lett-validert API-matvare: bare feltene vi bruker (resten beholdes via passthrough). */
export const ApiFood = z
  .object({
    foodId: z.string().min(1),
    foodGroupId: z.string().min(1),
    foodName: z.string().min(1),
    energy: z.object({ sourceId: z.string(), quantity: z.number(), unit: z.string() }),
    calories: z.object({ sourceId: z.string(), quantity: z.number(), unit: z.string() }),
    constituents: z.array(
      z.object({
        nutrientId: z.string(),
        sourceId: z.string().optional(),
        quantity: z.number().optional(),
        unit: z.string().optional(),
      }),
    ),
    portions: z
      .array(
        z.object({
          portionName: z.string(),
          portionUnit: z.string(),
          quantity: z.number(),
          unit: z.string(),
        }),
      )
      .optional(),
    searchKeywords: z.array(z.string()).optional(),
    /** Spiselig andel av hel vare i prosent. Tomt objekt når kilden ikke har den. */
    ediblePart: z
      .object({ percent: z.number().optional(), sourceId: z.string().optional() })
      .optional(),
  })
  .passthrough();
export type ApiFood = z.infer<typeof ApiFood>;

export interface FetchCatalogueOptions {
  /** Overstyr endepunktet (test). Default: det godkjente nb/foods.json. */
  endpoint?: string;
  /** Injiserbar fetch (test). Default: global fetch. */
  fetchImpl?: typeof fetch;
}

/**
 * Henter hele matvarekatalogen (foods.json) fra det godkjente API-et og parser hver matvare lett.
 * Matvarer som ikke har de nødvendige feltene (foodId/energy/…) hoppes over – katalogen inneholder
 * en del ufullstendige oppføringer vi ikke kan bruke uansett.
 */
export async function fetchFoodsCatalogue(options: FetchCatalogueOptions = {}): Promise<ApiFood[]> {
  const endpoint = options.endpoint ?? MATVARETABELLEN_FOODS_ENDPOINT;
  const doFetch = options.fetchImpl ?? fetch;
  const response = await doFetch(endpoint, {
    headers: {
      // Identifiserende User-Agent (kildepolicyen, ADR 0051).
      "User-Agent": "etisk-mat/0.1 (kildebelagt oppskriftsplattform; nutrition-import)",
      Accept: "application/json",
    },
  });
  if (!response.ok) {
    throw new Error(`Matvaretabellen-API-et svarte ${response.status} ${response.statusText}.`);
  }
  const json = (await response.json()) as { foods?: unknown[] };
  const foods: ApiFood[] = [];
  for (const raw of json.foods ?? []) {
    const parsed = ApiFood.safeParse(raw);
    if (parsed.success) foods.push(parsed.data);
  }
  return foods;
}

/** Én kildekode-oppføring i sources.json: koden + den menneskelesbare beskrivelsen. */
const ApiSource = z
  .object({ sourceId: z.string().min(1), description: z.string().min(1) })
  .passthrough();

/**
 * Henter kildekode-beskrivelsene (sources.json) fra det godkjente API-et og returnerer et oppslag
 * `sourceId → beskrivelse`. Brukes av innhentingsagenten til å fylle `_meta.sourceCodes` for nye
 * Matvaretabellen-kildekoder, slik at provenansen ikke får hull. Samme regler som foods.json.
 */
export async function fetchSourceCodes(
  options: FetchCatalogueOptions = {},
): Promise<Map<string, string>> {
  const endpoint = options.endpoint ?? MATVARETABELLEN_SOURCES_ENDPOINT;
  const doFetch = options.fetchImpl ?? fetch;
  const response = await doFetch(endpoint, {
    headers: {
      "User-Agent": "etisk-mat/0.1 (kildebelagt oppskriftsplattform; nutrition-import)",
      Accept: "application/json",
    },
  });
  if (!response.ok) {
    throw new Error(
      `Matvaretabellen-API-et (sources.json) svarte ${response.status} ${response.statusText}.`,
    );
  }
  const json = (await response.json()) as { sources?: unknown[] };
  const descriptions = new Map<string, string>();
  for (const raw of json.sources ?? []) {
    const parsed = ApiSource.safeParse(raw);
    if (parsed.success) descriptions.set(parsed.data.sourceId, parsed.data.description);
  }
  return descriptions;
}
