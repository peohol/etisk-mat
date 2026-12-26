"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { buildRecipeSubmission, type RecipeSubmission } from "@etisk-mat/domain";
import { submissionRoute } from "@etisk-mat/recipe-crawler";
import { createSupabaseAgentApiPorts, importFollowUpTask } from "@etisk-mat/agent-api";
import { DRAFT_SUBMISSION_FIELD } from "@/lib/form-draft/field";
import { parseSubmissionId } from "@/lib/form-draft/draft";
import { requestPipelineRun } from "@/lib/agent-api/pipeline-run";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getRecipeSubmissionRepository } from "@/lib/supabase/recipe-submission";

/**
 * Felles avslutning: revalidér «Ny oppskrift»-siden og hopp tilbake med status-flagg. Ved lagret
 * innsending sendes skjemaets utkast-id tilbake, så nettleseren bare sletter utkastet til nettopp
 * denne innsendingen.
 */
function finish(status: string, draftId?: string): never {
  revalidatePath("/admin/recipes/new");
  const params = new URLSearchParams({ status });
  if (draftId) params.set("utkast", draftId);
  redirect(`/admin/recipes/new?${params.toString()}`);
}

/**
 * Lagre en admin-innsendt oppskriftskandidat i pipeline-innboksen (ADR 0110). Rå tekst + valgfri
 * kilde/tittel/URL/notat kommer fra skjemaet; id, tidsstempler og status settes server-side (aldri fra
 * klienten). Skrives til Supabase via service_role (uautentisert admin foreløpig). Ingen tolkning av
 * teksten skjer her – det er pipelinens jobb senere.
 */
export async function createRecipeSubmission(formData: FormData): Promise<void> {
  await assertAdminAction();

  const rawText = String(formData.get("rawText") ?? "").trim();
  const sourceTitle = String(formData.get("sourceTitle") ?? "");
  const sourceUrl = String(formData.get("sourceUrl") ?? "");
  const note = String(formData.get("note") ?? "");
  const draftId = parseSubmissionId(formData.get(DRAFT_SUBMISSION_FIELD));

  if (!rawText && !sourceUrl.trim()) finish("empty");

  const repo = getRecipeSubmissionRepository();
  if (!repo) finish("nostore");

  let submission: RecipeSubmission | undefined;
  try {
    submission = buildRecipeSubmission(
      { rawText, sourceTitle, sourceUrl, note },
      { id: randomUUID(), now: new Date().toISOString() },
    );
  } catch {
    // Bygging/validering feilet (f.eks. ugyldig URL) – behold teksten ved å rapportere feil.
    finish("invalid");
  }
  if (!submission) finish("invalid");

  // Samme regel som intaket (ADR 20261226-0mm0): si fra nå i stedet for å lagre noe som aldri tas inn.
  const route = submissionRoute(submission);
  if (route.kind === "external") finish("external");
  if (route.kind === "own" && submission.rawText === submission.sourceUrl) finish("empty");

  try {
    await repo.create(submission);
  } catch {
    finish("error");
  }
  // Hendelse-trigging (ADR 0155/0158): varsle utførerens «kjør nå»-API så kjøringen starter uten
  // manuell hånd. Best-effort ETTER at innsendingen er trygt lagret. Vi AVVENTER varselet (bundet av
  // en 5 s timeout, kaster aldri) i stedet for å legge det i `after()`: på Vercel kan post-respons-
  // arbeid («after») fryses/forkastes når funksjonen avsluttes, så varselet ble aldri sendt. Ved å
  // avvente det her får vi også vite UTFALLET og kan vise admin i klartekst om varslingen virket –
  // uten at admin må lese serverlogger. Tidsplan-triggeren er uansett fallback (ingenting går tapt).
  // Er en kjøring alt i gang, bestilles ingen ny: innsendingen tas med i den neste.
  const trigger = await requestPipelineRun(
    { submissionIds: [submission.id] },
    "Ny oppskrift i innboksen.",
    "Admin (ny oppskrift)",
  ).catch(() => ({ outcome: "failed" as const }));
  await enqueueImportFollowUp(submission);
  finish(
    trigger.outcome === "sent"
      ? "ok_sent"
      : trigger.outcome === "already_running"
        ? "ok_waiting"
        : trigger.outcome === "failed"
          ? "ok_failed"
          : "ok_unconfigured",
    draftId,
  );
}

/**
 * Oppfølging i agentkøen (ADR 0188, trinn E): en `import_recipe`-oppgave følger med på at innsendingen
 * kommer inn i pipelinen, og ber om en ny kjøring hvis varselet til utføreren ikke virket. Utføreren er
 * fortsatt den som importerer. Best-effort: innsendingen er lagret, så en feil her stopper ikke admin.
 */
async function enqueueImportFollowUp(submission: RecipeSubmission): Promise<void> {
  const client = createSupabaseAdminClient();
  if (!client) return;
  try {
    await createSupabaseAgentApiPorts(client).queue.enqueue(
      importFollowUpTask(
        { submissionId: submission.id, sourceTitle: submission.sourceTitle ?? null },
        "Administrator i appen (ny oppskrift)",
      ),
    );
  } catch (error) {
    console.warn(
      `[recipe-imports] oppfølgingsoppgaven ble ikke opprettet: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
