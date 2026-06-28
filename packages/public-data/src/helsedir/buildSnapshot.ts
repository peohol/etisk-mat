import { computeSnapshotHash } from "../snapshotHash";
import {
  HELSEDIR_ATTRIBUTION,
  HELSEDIR_INNHOLD_ENDPOINT,
  HELSEDIR_LICENSE,
  HELSEDIR_PUBLISHER,
  HELSEDIR_SOURCE_RECORD_ID,
  HelsedirDocument,
  type HelsedirContentType,
  HelsedirMethodologySnapshot,
} from "./rawSchema";

const SNAPSHOT_HASH_ALGORITHM =
  "sha256 over kanonisk JSON (rekursivt alfabetisk sorterte objektnøkler) av `documents`-arrayen, " +
  "prefikset 'sha256:'. Reproduserbar via computeSnapshotHash i snapshotHash.ts.";

const DESCRIPTION =
  "Kontrollert Helsedirektoratet-metodikk-snapshot (Innholdstjeneste-API, api.helsedirektoratet.no/" +
  "innhold). Kuratert manifest av normative kostråd-/ernæringsdokumenter – IKKE en fullimport, og " +
  "ikke per-ingrediens-tall. Utgjør det sporbare metodiske grunnlaget for helseskåren " +
  "(scoring_methodology). Godkjent KUN for scoring_methodology (src-helsedir-kostrad, NLOD).";

const NOTE =
  "Dokumentmetadataene gjengis uendret fra Helsedirektoratet med attribusjon (NLOD: ikke endre det " +
  "faglige innholdet). Utvalget er kuratert (se curated.ts), ikke en fullimport. Mapping fra " +
  "normativt innhold til vekting i en helse-skåringsformel er bevisst IKKE gjort her – det krever en " +
  "egen, versjonert modellbeslutning (ADR 0077). De eksakte sidene «Kostråd og næringsstoffer» og " +
  "«Referanseverdier for energi og næringsstoffer» finnes ikke som diskrete API-ressurser; " +
  "referanseverdiene (NNR 2023) ligger transkribert i scoring/referenceIntake.ts (ADR 0102).";

/**
 * Rå listeoppføring fra Innholdstjenesten slik vi leser den (delmengde av feltene). Andre felt
 * ignoreres bevisst – vi lagrer kun stabile, siterbare metadata.
 */
export interface RawHelsedirEntry {
  id?: unknown;
  tittel?: unknown;
  dokumentType?: unknown;
  eier?: unknown;
  status?: unknown;
  spraak?: unknown;
  url?: unknown;
  forstPublisert?: unknown;
  sistFagligOppdatert?: unknown;
  sistOppdatert?: unknown;
  tema?: unknown;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

/** Eier-feltet er en array av navn; slå sammen til én streng, ev. fall tilbake til utgiver. */
function ownerLabel(eier: unknown): string {
  if (Array.isArray(eier)) {
    const names = eier.filter((e): e is string => typeof e === "string" && e.trim().length > 0);
    if (names.length > 0) return names.join(", ");
  }
  return HELSEDIR_PUBLISHER;
}

/**
 * Normaliserer én rå API-oppføring til et validert `HelsedirDocument`. Metadataene gjengis uendret
 * (NLOD); kun strukturen tilpasses. Kaster hvis påkrevde felt mangler – vi fabrikkerer aldri data.
 */
export function toHelsedirDocument(
  entry: RawHelsedirEntry,
  contentType: HelsedirContentType,
): HelsedirDocument {
  const id = asString(entry.id);
  const title = asString(entry.tittel);
  const url = asString(entry.url);
  if (id === null || title === null || url === null) {
    throw new Error(
      `Helsedir-dokument (${contentType}) mangler påkrevd felt (id/tittel/url): ${JSON.stringify({
        id: entry.id,
        tittel: entry.tittel,
        url: entry.url,
      })}.`,
    );
  }
  return HelsedirDocument.parse({
    id,
    contentType,
    title,
    documentType: asString(entry.dokumentType) ?? "Ukjent",
    owner: ownerLabel(entry.eier),
    status: asString(entry.status) ?? "Ukjent",
    language: asString(entry.spraak) ?? "no",
    url,
    firstPublished: asString(entry.forstPublisert),
    lastProfessionallyUpdated: asString(entry.sistFagligOppdatert),
    lastUpdated: asString(entry.sistOppdatert),
    themes: Array.isArray(entry.tema)
      ? entry.tema.filter((t): t is string => typeof t === "string")
      : [],
  });
}

export interface BuildHelsedirSnapshotOptions {
  /** Når dataen ble hentet (ISO med offset). Settes av innhentingsskriptet. */
  retrievedAt: string;
}

/**
 * Bygger en validert `HelsedirMethodologySnapshot` fra ferdig hentede dokumenter. Ren funksjon –
 * INGEN nettverk. Dokumentene sorteres på id slik at snapshoten (og hashen) er stabil uavhengig av
 * hente-/svarrekkefølge.
 */
export function buildHelsedirMethodologySnapshot(
  documents: HelsedirDocument[],
  options: BuildHelsedirSnapshotOptions,
): HelsedirMethodologySnapshot {
  if (documents.length === 0) {
    throw new Error("Ingen dokumenter å bygge Helsedir-metodikk-snapshot fra.");
  }
  const sorted = [...documents].sort((a, b) => a.id.localeCompare(b.id));
  const snapshotHash = computeSnapshotHash(sorted);

  return HelsedirMethodologySnapshot.parse({
    _meta: {
      description: DESCRIPTION,
      sourceRecordId: HELSEDIR_SOURCE_RECORD_ID,
      publisher: HELSEDIR_PUBLISHER,
      endpoint: HELSEDIR_INNHOLD_ENDPOINT,
      license: HELSEDIR_LICENSE,
      attribution: HELSEDIR_ATTRIBUTION,
      retrievedAt: options.retrievedAt,
      snapshotHashAlgorithm: SNAPSHOT_HASH_ALGORITHM,
      snapshotHash,
      isFullImport: false,
      note: NOTE,
    },
    documents: sorted,
  });
}
