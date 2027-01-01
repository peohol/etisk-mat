import { z } from "zod";
import { Id, IsoDate, IsoDateTime, isHttpUrl } from "./common";

/** Type kilde en opplysning stammer fra. */
export const SourceType = z.enum([
  "scientific_publication",
  "database",
  "official_guideline",
  "manufacturer",
  "manual_entry",
  "other",
]);
export type SourceType = z.infer<typeof SourceType>;

/** Vurdert pålitelighet for kilden. Inngår i confidence. */
export const SourceReliabilityTier = z.enum(["high", "medium", "low", "unknown"]);
export type SourceReliabilityTier = z.infer<typeof SourceReliabilityTier>;

/** Hvordan opplysningen ble hentet. */
export const RetrievalMethod = z.enum(["manual", "api", "file_import", "other"]);
export type RetrievalMethod = z.infer<typeof RetrievalMethod>;

/**
 * Provenance for en oppskrift, ingrediens eller vurdering.
 * Ikke-forhandlelig: ingenting publiseres uten en SourceMetadata.
 *
 * Ny data bør referere til en SourceRecord via `sourceRecordId` (kilderegisteret),
 * mens SourceMetadata fortsatt bærer snapshot-spesifikke felter som `retrievedAt`,
 * `snapshotHash` og `sourceVersion`.
 */
export const SourceMetadata = z.object({
  id: Id,
  /** Valgfri referanse til en SourceRecord i kilderegisteret. */
  sourceRecordId: Id.optional(),
  sourceType: SourceType,
  title: z.string().min(1),
  url: z.string().url().refine(isHttpUrl, "URL må være en http(s)-adresse.").optional(),
  publisher: z.string().min(1).optional(),
  authors: z.array(z.string().min(1)).optional(),
  publishedAt: IsoDate.optional(),
  retrievedAt: IsoDateTime,
  /** Hvordan opplysningen ble hentet. Standard manuell. */
  retrievalMethod: RetrievalMethod.default("manual"),
  /** Vurdert pålitelighet. Standard ukjent til den er vurdert. */
  reliabilityTier: SourceReliabilityTier.default("unknown"),
  /** Versjon/utgave av kilden (f.eks. databaseversjon eller publikasjonsutgave). */
  sourceVersion: z.string().min(1).optional(),
  /** Checksum/hash av hentet innhold, for reproduserbarhet. */
  snapshotHash: z.string().min(1).optional(),
  license: z.string().min(1).optional(),
  notes: z.string().optional(),
});
export type SourceMetadata = z.infer<typeof SourceMetadata>;

/** Hvor langt en kilde er vurdert for bruk. */
export const SourceApprovalStatus = z.enum(["candidate", "approved", "restricted", "rejected"]);
export type SourceApprovalStatus = z.infer<typeof SourceApprovalStatus>;

/** Hva kilden er tillatt brukt til (rettighets-/lisensmessig). */
export const SourceAllowedUse = z.enum([
  "full",
  "reference_only",
  "metadata_only",
  "restricted",
  "unknown",
]);
export type SourceAllowedUse = z.infer<typeof SourceAllowedUse>;

/** Datatyper/dimensjoner en kilde kan brukes for. */
export const SourceDimension = z.enum([
  "recipe",
  "nutrition",
  "price",
  "environment",
  "animal_welfare",
  "scoring_methodology",
  // Fysiske mål for enhetsomregning (vekt↔volum), f.eks. tetthet (g/ml) som gjør `ml`→`g`-masse
  // sporbar. Egen dimensjon fordi tetthet ikke er næring/miljø/etc.; se ADR 0082.
  "density",
  // Hvor lenge mat holder seg, til planlegging (docs/product/holdbarhet-og-oppbevaring.md).
  "shelf_life",
]);
export type SourceDimension = z.infer<typeof SourceDimension>;

/** Hvor ofte kilden oppdateres. */
export const UpdateCadence = z.enum(["static", "periodic", "continuous", "unknown"]);
export type UpdateCadence = z.infer<typeof UpdateCadence>;

/**
 * Registeroppføring for en kilde. Andre entiteter refererer til denne via
 * `SourceMetadata.sourceRecordId`. Registeret er kjernen i en eksplisitt kildepolicy.
 *
 * Invariant: en kilde kan bare være `approved` når lisens og tillatt bruk faktisk er
 * vurdert (lisens satt, `allowedUse` ulik `unknown`, og minst én tillatt dimensjon).
 * Kandidatkilder skal IKKE markeres som godkjent før dette er gjort.
 */
export const SourceRecord = z
  .object({
    id: Id,
    title: z.string().min(1),
    sourceType: SourceType,
    publisher: z.string().min(1).optional(),
    url: z.string().url().refine(isHttpUrl, "URL må være en http(s)-adresse.").optional(),
    license: z.string().min(1).optional(),
    sourceVersion: z.string().min(1).optional(),
    reliabilityTier: SourceReliabilityTier.default("unknown"),
    /** Vurderingsstatus. Standard er kandidat – ikke godkjent. */
    approvalStatus: SourceApprovalStatus.default("candidate"),
    /** Tillatt bruk. Standard `unknown` til rettigheter er vurdert. */
    allowedUse: SourceAllowedUse.default("unknown"),
    allowedForDimensions: z.array(SourceDimension).default([]),
    retrievalMethodsAllowed: z.array(RetrievalMethod).default([]),
    updateCadence: UpdateCadence.default("unknown"),
    notes: z.string().optional(),
    createdAt: IsoDateTime,
    updatedAt: IsoDateTime,
  })
  .refine(
    (record) =>
      record.approvalStatus !== "approved" ||
      (record.license !== undefined &&
        record.allowedUse !== "unknown" &&
        record.allowedForDimensions.length > 0),
    {
      message:
        "En 'approved' kilde må ha lisens, en konkret allowedUse (ikke 'unknown') og minst én tillatt dimensjon.",
      path: ["approvalStatus"],
    },
  );
export type SourceRecord = z.infer<typeof SourceRecord>;
