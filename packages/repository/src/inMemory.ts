import type { z } from "zod";
import { validate } from "@etisk-mat/validation";
import type { Repository } from "./types";
import {
  DuplicateEntityError,
  EntityNotFoundError,
  RepositoryError,
  RepositoryValidationError,
} from "./errors";

export interface InMemoryRepositoryOptions<T> {
  /** Henter ut id fra en validert entitet. Standard leser feltet `id`. */
  getId?: (entity: T) => string;
  /** Navn brukt i feilmeldinger (f.eks. "Recipe"). */
  name?: string;
}

function defaultGetId(entity: unknown): string {
  if (
    entity !== null &&
    typeof entity === "object" &&
    "id" in entity &&
    typeof (entity as { id: unknown }).id === "string"
  ) {
    return (entity as { id: string }).id;
  }
  throw new RepositoryError(
    "Entiteten mangler en streng-`id`. Oppgi `getId` i repository-options.",
  );
}

/**
 * In-memory implementasjon av Repository, primært for test og lokal utvikling.
 * Validerer ALL input mot det oppgitte Zod-skjemaet før lagring, slik at en
 * fremtidig Supabase/Postgres-implementasjon kan følge nøyaktig samme kontrakt.
 */
export class InMemoryRepository<TSchema extends z.ZodTypeAny> implements Repository<
  z.infer<TSchema>
> {
  private readonly store = new Map<string, z.infer<TSchema>>();
  private readonly schema: TSchema;
  private readonly getId: (entity: z.infer<TSchema>) => string;
  private readonly name: string;

  constructor(schema: TSchema, options: InMemoryRepositoryOptions<z.infer<TSchema>> = {}) {
    this.schema = schema;
    this.getId = options.getId ?? defaultGetId;
    this.name = options.name ?? "entity";
  }

  /** Validerer input mot skjemaet, eller kaster RepositoryValidationError. */
  private parse(input: unknown): z.infer<TSchema> {
    const result = validate(this.schema, input);
    if (!result.ok) {
      throw new RepositoryValidationError(this.name, result.issues);
    }
    return result.data;
  }

  /**
   * Lager en dyp kopi. Lagret tilstand isoleres fra kallere, slik at en
   * returnert verdi ikke kan muteres til å endre det lagrede (uten ny validering).
   */
  private clone(entity: z.infer<TSchema>): z.infer<TSchema> {
    return structuredClone(entity);
  }

  async save(input: unknown): Promise<z.infer<TSchema>> {
    const entity = this.parse(input);
    const id = this.getId(entity);
    if (this.store.has(id)) {
      throw new DuplicateEntityError(this.name, id);
    }
    this.store.set(id, this.clone(entity));
    return this.clone(entity);
  }

  async upsert(input: unknown): Promise<z.infer<TSchema>> {
    const entity = this.parse(input);
    const id = this.getId(entity);
    this.store.set(id, this.clone(entity));
    return this.clone(entity);
  }

  async findById(id: string): Promise<z.infer<TSchema> | null> {
    const found = this.store.get(id);
    return found === undefined ? null : this.clone(found);
  }

  async getById(id: string): Promise<z.infer<TSchema>> {
    const found = this.store.get(id);
    if (found === undefined) {
      throw new EntityNotFoundError(this.name, id);
    }
    return this.clone(found);
  }

  async list(): Promise<z.infer<TSchema>[]> {
    return [...this.store.values()].map((entity) => this.clone(entity));
  }

  async delete(id: string): Promise<void> {
    if (!this.store.delete(id)) {
      throw new EntityNotFoundError(this.name, id);
    }
  }

  async clear(): Promise<void> {
    this.store.clear();
  }
}
