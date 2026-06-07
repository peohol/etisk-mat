/**
 * Generisk repository-grensesnitt.
 *
 * Kontrakt (ikke-forhandlelig): `save` og `upsert` tar `unknown` og validerer
 * mot et domeneskjema (Zod) FØR data lagres. Dermed kan ingen data havne i
 * lageret uten å være gyldige iht. domenemodellen.
 *
 * Grensesnittet er lagringsuavhengig og kan senere implementeres mot
 * Supabase/Postgres uten at konsumentene endres.
 */
export interface Repository<T> {
  /** Validerer og oppretter en ny entitet. Kaster DuplicateEntityError hvis id finnes. */
  save(input: unknown): Promise<T>;
  /** Validerer og oppretter/erstatter en entitet basert på id. */
  upsert(input: unknown): Promise<T>;
  /** Henter en entitet, eller null hvis den ikke finnes. */
  findById(id: string): Promise<T | null>;
  /** Henter en entitet, eller kaster EntityNotFoundError. */
  getById(id: string): Promise<T>;
  /** Lister alle entiteter. */
  list(): Promise<T[]>;
  /** Sletter en entitet, eller kaster EntityNotFoundError. */
  delete(id: string): Promise<void>;
  /** Tømmer lageret (primært for test). */
  clear(): Promise<void>;
}
