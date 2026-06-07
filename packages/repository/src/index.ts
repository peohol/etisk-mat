// Repository-lag (v1).
//
// Et lagringsuavhengig grensesnitt som håndhever at all data valideres mot
// domeneskjema (Zod) før lagring. In-memory-implementasjonen brukes i test og
// lokal utvikling; en Supabase/Postgres-implementasjon kan følge samme kontrakt.
// Ingen ekstern tilkobling i v1.

export type { Repository } from "./types";
export {
  RepositoryError,
  RepositoryValidationError,
  EntityNotFoundError,
  DuplicateEntityError,
} from "./errors";
export { InMemoryRepository } from "./inMemory";
export type { InMemoryRepositoryOptions } from "./inMemory";

// Kontrakt/policy for fremtidig produksjonslagring (ingen Supabase-avhengighet).
export {
  DEFAULT_PRODUCTION_POLICY,
  FIXTURE_POLICY,
  DEFAULT_REFERENCE_POLICY,
  idMeetsPolicy,
} from "./policy";
export type {
  ProductionRepositoryPolicy,
  ReferenceValidationPolicy,
  RepositoryContext,
  ProductionRepositoryOptions,
} from "./policy";

// Supabase-backet SourceRecord-repository (Fase 8B-1). Server-side; ingen klientbruk.
export { SupabaseSourceRecordRepository } from "./supabase/sourceRecordRepository";
export { createSupabaseSourceRecordStore } from "./supabase/sourceRecordStore";
export { createSupabaseServerClient } from "./supabase/client";
export type { SupabaseClient } from "./supabase/client";
export { toSourceRecordRow, fromSourceRecordRow } from "./supabase/sourceRecordRow";
export type { SourceRecordRow, SourceRecordRowStore } from "./supabase/sourceRecordRow";
