import type { SupabaseClient } from "@supabase/supabase-js";
import { RepositoryError } from "../errors";
import type { SourceRecordRowStore } from "./sourceRecordRow";
import type { SourceSnapshotRowStore } from "./sourceSnapshotRow";

/**
 * Smale, enkeltansvarlige referansesjekk-porter (interface segregation). Hvert repository tar
 * inn akkurat den/de porten(e) det trenger for å pre-sjekke at en referanse finnes før DB.
 * Bevisst IKKE ett stort generisk referansesystem – bare små eksistens-sjekker.
 *
 * Referansepolicy (se ADR 0020): repository-laget pre-sjekker en referanse når den er eksplisitt
 * i domenemodellen, når det gir en mer brukbar/deterministisk feil, eller når den ikke kan
 * uttrykkes som en enkel hard FK (polymorf). DB-FK er fortsatt det autoritative sikkerhetsnettet.
 */
export interface SourceRecordReferenceChecker {
  sourceRecordExists(id: string): Promise<boolean>;
  sourceRecordIsApproved(id: string): Promise<boolean>;
}
export interface SourceSnapshotReferenceChecker {
  sourceSnapshotExists(id: string): Promise<boolean>;
}
export interface EvidenceReferenceChecker {
  evidenceExists(id: string): Promise<boolean>;
}
export interface IngredientReferenceChecker {
  ingredientExists(id: string): Promise<boolean>;
}

/** Sammensatt port for kilde-flyten (kilderegister + snapshot). Brukt av EvidenceItem/Recipe. */
export interface ReferenceChecker
  extends SourceRecordReferenceChecker,
    SourceSnapshotReferenceChecker {}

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

// Lette eksistens-sjekker backet av Supabase (direkte spørringer mot id-kolonnen).
async function rowExists(client: SupabaseClient, table: string, id: string): Promise<boolean> {
  const { data, error } = await client.from(table).select("id").eq("id", id).maybeSingle();
  if (error) {
    throw new RepositoryError(`Supabase select (${table}) feilet: ${error.message}`);
  }
  return data !== null;
}

export function createSupabaseEvidenceReferenceChecker(
  client: SupabaseClient,
): EvidenceReferenceChecker {
  return {
    async evidenceExists(id: string): Promise<boolean> {
      return rowExists(client, "evidence_items", id);
    },
  };
}

export function createSupabaseIngredientReferenceChecker(
  client: SupabaseClient,
): IngredientReferenceChecker {
  return {
    async ingredientExists(id: string): Promise<boolean> {
      return rowExists(client, "ingredients", id);
    },
  };
}

export function createSupabaseSourceSnapshotReferenceChecker(
  client: SupabaseClient,
): SourceSnapshotReferenceChecker {
  return {
    async sourceSnapshotExists(id: string): Promise<boolean> {
      return rowExists(client, "source_snapshots", id);
    },
  };
}

export function createSupabaseSourceRecordReferenceChecker(
  client: SupabaseClient,
): SourceRecordReferenceChecker {
  return {
    async sourceRecordExists(id: string): Promise<boolean> {
      return rowExists(client, "source_records", id);
    },
    async sourceRecordIsApproved(id: string): Promise<boolean> {
      const { data, error } = await client
        .from("source_records")
        .select("approval_status")
        .eq("id", id)
        .maybeSingle();
      if (error) {
        throw new RepositoryError(`Supabase select (source_records) feilet: ${error.message}`);
      }
      return (data as { approval_status: string } | null)?.approval_status === "approved";
    },
  };
}
