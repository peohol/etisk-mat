import type { z } from "zod";

/** Basisfeil for repository-laget. */
export class RepositoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RepositoryError";
  }
}

/** Kastes når input ikke validerer mot domeneskjemaet før lagring. */
export class RepositoryValidationError extends RepositoryError {
  readonly entityName: string;
  readonly issues: z.ZodIssue[];

  constructor(entityName: string, issues: z.ZodIssue[]) {
    super(`Validering feilet for ${entityName}: ${issues.length} problem(er).`);
    this.name = "RepositoryValidationError";
    this.entityName = entityName;
    this.issues = issues;
  }
}

/** Kastes når en entitet ikke finnes. */
export class EntityNotFoundError extends RepositoryError {
  readonly entityName: string;
  readonly id: string;

  constructor(entityName: string, id: string) {
    super(`Fant ikke ${entityName} med id "${id}".`);
    this.name = "EntityNotFoundError";
    this.entityName = entityName;
    this.id = id;
  }
}

/** Kastes ved `save` når en entitet med samme id allerede finnes. */
export class DuplicateEntityError extends RepositoryError {
  readonly entityName: string;
  readonly id: string;

  constructor(entityName: string, id: string) {
    super(`${entityName} med id "${id}" finnes allerede. Bruk upsert for å erstatte.`);
    this.name = "DuplicateEntityError";
    this.entityName = entityName;
    this.id = id;
  }
}
