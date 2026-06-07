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
