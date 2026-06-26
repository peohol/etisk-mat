import { RecipeSubmission } from "@etisk-mat/domain";

/** Rad i `recipe_submissions`-tabellen (snake_case). */
export interface RecipeSubmissionRow {
  id: string;
  raw_text: string;
  source_title: string | null;
  source_url: string | null;
  submitted_by: string | null;
  note: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

/** Lagringsuavhengig port for `recipe_submissions`. */
export interface RecipeSubmissionRowStore {
  insert(row: RecipeSubmissionRow): Promise<void>;
  selectById(id: string): Promise<RecipeSubmissionRow | null>;
  selectAll(): Promise<RecipeSubmissionRow[]>;
  updateStatus(id: string, status: string, updatedAt: string): Promise<boolean>;
  deleteById(id: string): Promise<boolean>;
}

/** Mapper en validert RecipeSubmission til en databaserad. */
export function toRecipeSubmissionRow(submission: RecipeSubmission): RecipeSubmissionRow {
  return {
    id: submission.id,
    raw_text: submission.rawText,
    source_title: submission.sourceTitle ?? null,
    source_url: submission.sourceUrl ?? null,
    submitted_by: submission.submittedBy ?? null,
    note: submission.note ?? null,
    status: submission.status,
    created_at: submission.createdAt,
    updated_at: submission.updatedAt,
  };
}

/** Mapper en databaserad tilbake til en validert RecipeSubmission. */
export function fromRecipeSubmissionRow(row: RecipeSubmissionRow): RecipeSubmission {
  return RecipeSubmission.parse({
    id: row.id,
    rawText: row.raw_text,
    ...(row.source_title !== null ? { sourceTitle: row.source_title } : {}),
    ...(row.source_url !== null ? { sourceUrl: row.source_url } : {}),
    ...(row.submitted_by !== null ? { submittedBy: row.submitted_by } : {}),
    ...(row.note !== null ? { note: row.note } : {}),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}
