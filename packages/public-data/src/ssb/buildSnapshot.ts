import type { ParsedKpiDataset } from "./jsonStat";
import { computeSnapshotHash } from "../snapshotHash";
import {
  type PxQuery,
  SSB_ATTRIBUTION,
  SSB_KPI_TABLE_ENDPOINT,
  SSB_KPI_TABLE_ID,
  SSB_LICENSE,
  SSB_PUBLISHER,
  SSB_SOURCE_RECORD_ID,
  SsbPriceIndexRow,
  SsbPriceIndexSnapshot,
} from "./rawSchema";

const SNAPSHOT_HASH_ALGORITHM =
  "sha256 over kanonisk JSON (rekursivt alfabetisk sorterte objektnøkler) av { months, rows }, prefikset 'sha256:'. Reproduserbar via computeSnapshotHash i snapshotHash.ts.";

const DESCRIPTION =
  "Kontrollert SSB-snapshot (PxWebApi, tabell 14700: Konsumprisindeks etter vare- og tjenestegruppe): " +
  "indeksen per måned for matvaregruppene ingrediensene er koblet til – IKKE en fullimport. Brukes til å " +
  "justere gamle butikkpriser for prisstigning. Godkjent KUN for price (src-ssb, NLOD/CC BY 4.0).";

const NOTE =
  "Tallene gjengis uendret fra SSB med attribusjon (NLOD/CC BY 4.0). null = SSB har ikke tall for måneden; " +
  "gruppen over brukes da. Tabell 14700 erstattet den avsluttede 03013 fra 10.02.2026.";

/** Rader sortert på varegruppekode, så snapshoten (og hashen) er stabil uavhengig av svarrekkefølge. */
export function buildSnapshotRows(parsed: ParsedKpiDataset): SsbPriceIndexRow[] {
  return parsed.groups
    .map(({ code, label, values }) => {
      // Under SSBs revisjonsvindu kan tall midlertidig komme som 0. Indeksen er alltid positiv.
      const implausible = values.find((value) => value !== null && !(value > 0));
      if (implausible !== undefined) {
        throw new Error(
          `Varegruppe ${code} (${label}) har en uplausibel konsumprisindeks (${implausible}). ` +
            "Avbryter uten å skrive (kan skje under SSBs revisjonsvindu; prøv igjen senere).",
        );
      }
      if (values.at(-1) == null) {
        throw new Error(
          `Varegruppe ${code} (${label}) mangler konsumprisindeks for siste måned (${parsed.months.at(-1)}).`,
        );
      }
      return SsbPriceIndexRow.parse({ groupCode: code, groupLabel: label, index: values });
    })
    .sort((a, b) => (a.groupCode < b.groupCode ? -1 : 1));
}

export interface BuildSnapshotOptions {
  /** Når dataen ble hentet (ISO). Settes av innhentingsskriptet til hentetidspunktet. */
  retrievedAt: string;
  /** Den eksakte PxWebApi-spørringen som ble brukt (lagres for reproduserbarhet). */
  query: PxQuery;
}

/**
 * Bygger en validert snapshot fra et parset datasett. Ren funksjon (ingen nettverk/IO): innhentingsskriptet
 * henter datasettet, denne bygger og validerer, og testene gjenberegner hashen.
 */
export function buildSsbPriceIndexSnapshot(
  parsed: ParsedKpiDataset,
  options: BuildSnapshotOptions,
): SsbPriceIndexSnapshot {
  if (parsed.updated === undefined) {
    throw new Error(
      "Datasettet mangler `updated` (SSBs oppdateringstidspunkt) – kan ikke spore provenans.",
    );
  }
  const { months } = parsed;
  const rows = buildSnapshotRows(parsed);
  return SsbPriceIndexSnapshot.parse({
    _meta: {
      description: DESCRIPTION,
      sourceRecordId: SSB_SOURCE_RECORD_ID,
      publisher: SSB_PUBLISHER,
      endpoint: SSB_KPI_TABLE_ENDPOINT,
      tableId: SSB_KPI_TABLE_ID,
      tableTitle: parsed.tableTitle ?? `${SSB_KPI_TABLE_ID}: Konsumprisindeks`,
      indexBaseLabel: parsed.contentLabel,
      license: SSB_LICENSE,
      attribution: SSB_ATTRIBUTION,
      retrievedAt: options.retrievedAt,
      sourceUpdated: parsed.updated,
      query: options.query,
      snapshotHashAlgorithm: SNAPSHOT_HASH_ALGORITHM,
      snapshotHash: computeSnapshotHash({ months, rows }),
      isFullImport: false,
      note: NOTE,
    },
    months,
    rows,
  });
}
