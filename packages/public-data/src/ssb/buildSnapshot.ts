import type { ParsedKpiDataset } from "./jsonStat";
import { computeSnapshotHash } from "../snapshotHash";
import {
  type PxQuery,
  SSB_ATTRIBUTION,
  SSB_CONTENT_CODES,
  SSB_KPI_TABLE_ENDPOINT,
  SSB_KPI_TABLE_ID,
  SSB_LICENSE,
  SSB_PUBLISHER,
  SSB_SOURCE_RECORD_ID,
  SsbPriceRow,
  SsbPriceSnapshot,
} from "./rawSchema";

const SNAPSHOT_HASH_ALGORITHM =
  "sha256 over kanonisk JSON (rekursivt alfabetisk sorterte objektnøkler) av `rows`-arrayen, prefikset 'sha256:'. Reproduserbar via computeSnapshotHash i snapshotHash.ts.";

const DESCRIPTION =
  "Kontrollert SSB-pris-snapshot (PxWebApi, tabell 14700: Konsumprisindeks etter vare- og " +
  "tjenestegruppe). Kuratert utvalg matvaregrupper for siste måned – IKKE en fullimport. Gir " +
  "prisnivå/-utvikling per matvaregruppe (referanseår = 100 + 12-måneders endring), ikke " +
  "butikkpriser per ingrediens. Godkjent KUN for price (src-ssb, NLOD/CC BY 4.0).";

const NOTE =
  "Tallene gjengis uendret fra SSB med attribusjon (NLOD/CC BY 4.0). Vekten (promille) viser hvor " +
  "stor andel av forbruket gruppen utgjør. Mapping til en pris-skår er bevisst ikke gjort her – det " +
  "krever en ratifisert, versjonert pris-formel (egen beslutning). Tabell 14700 erstattet den " +
  "avsluttede 03013 fra 10.02.2026.";

/** Rader sortert på COICOP-kode, så snapshoten (og hashen) er stabil uavhengig av svarrekkefølge. */
export function buildSnapshotRows(parsed: ParsedKpiDataset): SsbPriceRow[] {
  const rows = parsed.groups.map((group) => {
    const indexValue = group.byContent[SSB_CONTENT_CODES.index];
    if (indexValue === undefined || indexValue === null) {
      throw new Error(
        `Varegruppe ${group.code} (${group.label}) mangler konsumprisindeks (KpiIndMnd).`,
      );
    }
    // Avvis uplausible verdier (Codex P2): under SSBs revisjons-/metadatavindu kan tall midlertidig
    // komme som 0 før publisering. Prikker blir `null` (avvist over), men en 0 ville ellers passere
    // og bli hashet/committet som en gyldig rad. KPI for matvaregrupper er alltid positiv.
    if (!Number.isFinite(indexValue) || indexValue <= 0) {
      throw new Error(
        `Varegruppe ${group.code} (${group.label}) har en uplausibel konsumprisindeks (${indexValue}). ` +
          "KPI skal være positiv – avbryter uten å skrive (kan skje under SSBs revisjonsvindu; prøv igjen senere).",
      );
    }
    return SsbPriceRow.parse({
      groupCode: group.code,
      groupLabel: group.label,
      index: indexValue,
      monthlyChangePct: group.byContent[SSB_CONTENT_CODES.monthlyChangePct] ?? null,
      yearlyChangePct: group.byContent[SSB_CONTENT_CODES.yearlyChangePct] ?? null,
      weightPerMille: group.byContent[SSB_CONTENT_CODES.weightPerMille] ?? null,
    });
  });
  return rows.sort((a, b) => a.groupCode.localeCompare(b.groupCode));
}

export interface BuildSnapshotOptions {
  /** Når dataen ble hentet (ISO). Settes av innhentingsskriptet til hentetidspunktet. */
  retrievedAt: string;
  /** Den eksakte PxWebApi-spørringen som ble brukt (lagres for reproduserbarhet). */
  query: PxQuery;
  /** Endepunkt-overstyring (test). Default: den godkjente tabell-URL-en. */
  endpoint?: string;
}

/**
 * Bygger en validert SSB-pris-snapshot fra et parset datasett. Ren funksjon (ingen nettverk/IO):
 * innhentingsskriptet henter datasettet, denne bygger og validerer snapshoten, og testene
 * gjenberegner hashen.
 */
export function buildSsbPriceSnapshot(
  parsed: ParsedKpiDataset,
  options: BuildSnapshotOptions,
): SsbPriceSnapshot {
  const rows = buildSnapshotRows(parsed);
  const indexBaseLabel = parsed.contentLabels[SSB_CONTENT_CODES.index] ?? "Konsumprisindeks";
  if (parsed.updated === undefined) {
    throw new Error(
      "Datasettet mangler `updated` (SSBs oppdateringstidspunkt) – kan ikke spore provenans.",
    );
  }
  return SsbPriceSnapshot.parse({
    _meta: {
      description: DESCRIPTION,
      sourceRecordId: SSB_SOURCE_RECORD_ID,
      publisher: SSB_PUBLISHER,
      endpoint: options.endpoint ?? SSB_KPI_TABLE_ENDPOINT,
      tableId: SSB_KPI_TABLE_ID,
      tableTitle: parsed.tableTitle ?? `${SSB_KPI_TABLE_ID}: Konsumprisindeks`,
      indexBaseLabel,
      period: parsed.period.code,
      license: SSB_LICENSE,
      attribution: SSB_ATTRIBUTION,
      retrievedAt: options.retrievedAt,
      sourceUpdated: parsed.updated,
      query: options.query,
      snapshotHashAlgorithm: SNAPSHOT_HASH_ALGORITHM,
      snapshotHash: computeSnapshotHash(rows),
      isFullImport: false,
      note: NOTE,
    },
    rows,
  });
}
