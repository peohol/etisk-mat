import type { SourceRecordRowStore } from "./sourceRecordRow";
import type { SourceSnapshotRowStore } from "./sourceSnapshotRow";

/**
 * Enkel port for referansesjekk før lagring. Bevisst smal (ikke et generisk system).
 * Kan testes med fake stores.
 */
export interface ReferenceChecker {
  sourceRecordExists(id: string): Promise<boolean>;
  sourceRecordIsApproved(id: string): Promise<boolean>;
  sourceSnapshotExists(id: string): Promise<boolean>;
}

export interface ReferenceCheckerStores {
  sourceRecords: SourceRecordRowStore;
  sourceSnapshots: SourceSnapshotRowStore;
}

/** Bygger en ReferenceChecker fra rad-portene (samme porter repositoryene bruker). */
export function createReferenceChecker(stores: ReferenceCheckerStores): ReferenceChecker {
  return {
    async sourceRecordExists(id: string): Promise<boolean> {
      return (await stores.sourceRecords.selectById(id)) !== null;
    },
    async sourceRecordIsApproved(id: string): Promise<boolean> {
      const row = await stores.sourceRecords.selectById(id);
      return row !== null && row.approval_status === "approved";
    },
    async sourceSnapshotExists(id: string): Promise<boolean> {
      return (await stores.sourceSnapshots.selectById(id)) !== null;
    },
  };
}
