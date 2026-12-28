"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { buildRecipeSubmission, type RecipeSubmission } from "@etisk-mat/domain";
import { submissionRoute } from "@etisk-mat/recipe-crawler";
import { DRAFT_SUBMISSION_FIELD } from "@/lib/form-draft/field";
import { parseSubmissionId } from "@/lib/form-draft/draft";
import { submitRecipes } from "@/lib/agent-api/submit-recipes";
import { assertAdminAction } from "@/lib/supabase/admin-auth";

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

  const result = await submitRecipes([submission], {
    reason: "Ny oppskrift i innboksen.",
    requestedBy: "Administrator i appen (ny oppskrift)",
  });
  if (!result) finish("nostore");
  if (result.failed.length > 0) finish("error");
  finish(
    result.run === "sent"
      ? "ok_sent"
      : result.run === "already_running"
        ? "ok_waiting"
        : result.run === "failed"
          ? "ok_failed"
          : "ok_unconfigured",
    draftId,
  );
}
