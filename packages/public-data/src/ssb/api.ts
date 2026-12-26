import { JsonStatDataset, parseKpiDataset, type ParsedKpiDataset } from "./jsonStat";
import { SSB_PRICE_GROUP_CODES } from "./ingredientGroups";
import {
  PxQuery,
  SSB_GROUP_DIMENSION,
  SSB_INDEX_CONTENT_CODE,
  SSB_INDEX_MONTHS,
  SSB_KPI_TABLE_ENDPOINT,
} from "./rawSchema";

/**
 * Tynt klientlag mot SSBs åpne statistikk-API (PxWebApi på data.ssb.no). Dette er det ENESTE laget
 * som gjør et nettverkskall for SSB-pris – parsing, bygging og snapshot er rene/offline (testbare).
 * SSB er menneskelig godkjent KUN for `price` (ADR 0051/kilderegisteret); vi henter strukturerte
 * fakta (ingen prosa/bilder), identifiserer oss med User-Agent, og snapshotter resultatet med
 * attribusjon. Ingen systematisk tømming, ingen fri crawling.
 */

const USER_AGENT =
  "etisk-mat/0.1 (kildebelagt oppskriftsplattform; price-import; +https://www.etiskmat.no)";

/** Bygger PxWebApi-spørringen: indeksen for de koblede varegruppene, siste `SSB_INDEX_MONTHS` måneder. */
export function buildPriceIndexQuery(): PxQuery {
  return PxQuery.parse({
    query: [
      {
        code: SSB_GROUP_DIMENSION,
        selection: { filter: "item", values: [...SSB_PRICE_GROUP_CODES] },
      },
      {
        code: "ContentsCode",
        selection: { filter: "item", values: [SSB_INDEX_CONTENT_CODE] },
      },
      // `top N` = de N siste tilgjengelige månedene.
      { code: "Tid", selection: { filter: "top", values: [String(SSB_INDEX_MONTHS)] } },
    ],
    response: { format: "json-stat2" },
  });
}

export interface FetchKpiOptions {
  /** Overstyr endepunktet (test). Default: den godkjente tabell-URL-en (14700). */
  endpoint?: string;
  /** Injiserbar fetch (test). Default: global fetch. */
  fetchImpl?: typeof fetch;
  /** Overstyr spørringen (test). Default: buildPriceIndexQuery(). */
  query?: PxQuery;
}

export interface FetchKpiResult {
  parsed: ParsedKpiDataset;
  query: PxQuery;
}

/**
 * Henter konsumprisindeksen for de koblede matvaregruppene fra SSBs PxWebApi og parser svaret.
 * Validerer JSON-stat2-strukturen før parsing; kaster med en forklarende feil ved ikke-2xx-svar.
 */
export async function fetchPriceIndex(options: FetchKpiOptions = {}): Promise<FetchKpiResult> {
  const endpoint = options.endpoint ?? SSB_KPI_TABLE_ENDPOINT;
  const query = options.query ?? buildPriceIndexQuery();
  const doFetch = options.fetchImpl ?? fetch;
  const response = await doFetch(endpoint, {
    method: "POST",
    headers: {
      "User-Agent": USER_AGENT,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(query),
  });
  if (!response.ok) {
    throw new Error(
      `SSBs PxWebApi (${endpoint}) svarte ${response.status} ${response.statusText}.`,
    );
  }
  const json: unknown = await response.json();
  const dataset = JsonStatDataset.parse(json);
  return { parsed: parseKpiDataset(dataset), query };
}
