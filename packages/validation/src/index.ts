import type { z } from "zod";

/**
 * Felles valideringslag.
 *
 * Ikke-forhandlelig: ALL agent-output skal valideres mot et eksplisitt
 * Zod-skjema før lagring. Bruk `validate` når feil skal håndteres som data,
 * og `validateOrThrow` rett før persistering der ugyldige data er en
 * uopprettelig feil.
 */

export interface ValidationOk<T> {
  ok: true;
  data: T;
}

export interface ValidationErr {
  ok: false;
  issues: z.ZodIssue[];
}

export type ValidationResult<T> = ValidationOk<T> | ValidationErr;

export class ValidationError extends Error {
  readonly issues: z.ZodIssue[];

  constructor(message: string, issues: z.ZodIssue[]) {
    super(message);
    this.name = "ValidationError";
    this.issues = issues;
  }
}

/** Validerer ukjente data mot et Zod-skjema uten å kaste. */
export function validate<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  data: unknown,
): ValidationResult<z.infer<TSchema>> {
  const result = schema.safeParse(data);
  if (result.success) {
    return { ok: true, data: result.data };
  }
  return { ok: false, issues: result.error.issues };
}

/** Validerer og kaster `ValidationError` ved feil. */
export function validateOrThrow<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  data: unknown,
  context = "data",
): z.infer<TSchema> {
  const result = validate(schema, data);
  if (!result.ok) {
    throw new ValidationError(
      `Validering feilet for ${context}: ${result.issues.length} problem(er).`,
      result.issues,
    );
  }
  return result.data;
}

/** Kort, lesbar oppsummering av valideringsproblemer (nyttig i logger). */
export function formatIssues(issues: z.ZodIssue[]): string {
  return issues
    .map((issue) => {
      const path = issue.path.join(".") || "(rot)";
      return `${path}: ${issue.message}`;
    })
    .join("; ");
}
