import "server-only";
import type { RecipeSubmission } from "@etisk-mat/domain";
import { createSupabaseAgentApiPorts, importFollowUpTask } from "@etisk-mat/agent-api";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRecipeSubmissionRepository } from "@/lib/supabase/recipe-submission";
import { requestPipelineRun, type PipelineRunOutcome } from "./pipeline-run";

export interface SubmitRecipesResult {
  saved: RecipeSubmission[];
  /** Innsendinger som alt lå der med samme id: et samtidig eller tidligere kall kom først. */
  existing: RecipeSubmission[];
  /** Innsendinger databasen ikke tok imot. De andre er lagret. */
  failed: RecipeSubmission[];
  /** Utfallet av bestillingen av en kjøring, eller `null` når ingenting ble lagret. */
  run: PipelineRunOutcome["outcome"] | null;
}

/**
 * Den ene veien inn i innboksen, fra «Ny oppskrift» og fra agentene: lagrer innsendingene, ber om ÉN kjøring
 * for alle og legger oppfølgingen i agentkøen (ADR 0188). Kalleren har alt sjekket hvor de kommer fra. Gir
 * `null` når databasen ikke er satt opp.
 *
 * Kjøringen og oppfølgingen er best-effort etter at innsendingene er trygt lagret (ADR 0155/0158). Er en
 * kjøring alt i gang, bestilles ingen ny: innsendingene tas med i den neste. Varselet AVVENTES (5 s grense) i
 * stedet for å legges i `after()`, som Vercel kan fryse før det er sendt, og fordi kalleren viser utfallet.
 */
export async function submitRecipes(
  submissions: readonly RecipeSubmission[],
  { reason, requestedBy }: { reason: string; requestedBy: string },
): Promise<SubmitRecipesResult | null> {
  const repo = getRecipeSubmissionRepository();
  if (!repo) return null;
  const saved: RecipeSubmission[] = [];
  const existing: RecipeSubmission[] = [];
  const failed: RecipeSubmission[] = [];
  for (const submission of submissions) {
    try {
      saved.push(await repo.create(submission));
    } catch (error) {
      const stored = await repo.findById(submission.id).catch(() => null);
      if (stored) {
        existing.push(stored);
        continue;
      }
      console.warn(`[recipe-submissions] ikke lagret: ${errorText(error)}`);
      failed.push(submission);
    }
  }
  if (saved.length === 0) return { saved, existing, failed, run: null };
  const { outcome } = await requestPipelineRun(
    { submissionIds: saved.map(({ id }) => id) },
    reason,
    requestedBy,
  ).catch(() => ({ outcome: "failed" as const }));
  await enqueueFollowUps(saved, requestedBy);
  return { saved, existing, failed, run: outcome };
}

/**
 * En `import_recipe`-oppgave per innsending følger med på at den kommer inn i pipelinen, og ber om en ny
 * kjøring hvis varselet til utføreren ikke virket (trinn E). En feil her stopper ingen: koordinatoren legger
 * inn det som mangler med `enqueue_recipe_import_tasks`.
 */
async function enqueueFollowUps(
  submissions: readonly RecipeSubmission[],
  createdBy: string,
): Promise<void> {
  const client = createSupabaseAdminClient();
  if (!client) return;
  try {
    const { queue } = createSupabaseAgentApiPorts(client);
    for (const { id, sourceTitle } of submissions) {
      await queue.enqueue(
        importFollowUpTask({ submissionId: id, sourceTitle: sourceTitle ?? null }, createdBy),
      );
    }
  } catch (error) {
    console.warn(`[recipe-imports] oppfølgingsoppgaven ble ikke opprettet: ${errorText(error)}`);
  }
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
