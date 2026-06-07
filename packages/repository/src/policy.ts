import { isFixtureId, isUuid } from "@etisk-mat/domain";

// Rene typer og policyer for produksjonslagring. Ingen Supabase-/database-
// avhengighet her – dette er kontrakten en fremtidig SupabaseRepository skal følge.

/** Hvilke ID-er som godtas for lagring. */
export interface ProductionRepositoryPolicy {
  /** Krev ekte UUID for lagrede entiteter. */
  requireUuid: boolean;
  /** Tillat lesbare fixture-ID-er (kun for ikke-produksjon/test). */
  allowFixtureIds: boolean;
}

/** Standardpolicy for produksjon: krev UUID, ikke tillat fixture-ID-er. */
export const DEFAULT_PRODUCTION_POLICY: ProductionRepositoryPolicy = {
  requireUuid: true,
  allowFixtureIds: false,
};

/** Mildere policy for fixture-/testlagring: UUID er ok, men lesbare id-er tillates. */
export const FIXTURE_POLICY: ProductionRepositoryPolicy = {
  requireUuid: false,
  allowFixtureIds: true,
};

/** Hvordan referanser mellom entiteter skal valideres før lagring. */
export interface ReferenceValidationPolicy {
  /** Krev at `sourceRecordId` peker på en eksisterende SourceRecord. */
  requireSourceRecordExists: boolean;
  /** Krev at en referert SourceRecord har `approvalStatus = "approved"`. */
  requireApprovedSource: boolean;
  /** Krev at `provenanceRunId` peker på en eksisterende ProvenanceRun. */
  requireProvenanceRunExists: boolean;
}

/** Standard referansepolicy for produksjon. */
export const DEFAULT_REFERENCE_POLICY: ReferenceValidationPolicy = {
  requireSourceRecordExists: true,
  requireApprovedSource: true,
  requireProvenanceRunExists: true,
};

/** Miljøet et repository kjører i, uten å binde seg til en konkret backend. */
export interface RepositoryContext {
  /** `production` håndhever streng policy; `fixture`/`test` er mildere. */
  environment: "production" | "fixture" | "test";
}

/** Opsjoner for et produksjons-repository (f.eks. en fremtidig SupabaseRepository). */
export interface ProductionRepositoryOptions {
  context: RepositoryContext;
  /** Overstyr deler av ID-policyen. */
  production?: Partial<ProductionRepositoryPolicy>;
  /** Overstyr deler av referansepolicyen. */
  reference?: Partial<ReferenceValidationPolicy>;
}

/**
 * Avgjør om en id tilfredsstiller en lagringspolicy. Ren funksjon, ingen I/O.
 *
 * - En gyldig UUID godtas alltid.
 * - Ellers godtas kun lesbare fixture-ID-er, og bare når policyen tillater det.
 */
export function idMeetsPolicy(id: string, policy: ProductionRepositoryPolicy): boolean {
  if (isUuid(id)) {
    return true;
  }
  if (policy.requireUuid) {
    return false;
  }
  return policy.allowFixtureIds && isFixtureId(id);
}
