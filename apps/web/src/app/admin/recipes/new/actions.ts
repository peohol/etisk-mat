"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { buildRecipeSubmission, type RecipeSubmission } from "@etisk-mat/domain";
import { triggerPipelineRun } from "@/lib/pipeline-trigger";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getRecipeSubmissionRepository } from "@/lib/supabase/recipe-submission";

/** Felles avslutning: revalidér «Ny oppskrift»-siden og hopp tilbake med status-flagg. */
function finish(status: string): never {
  revalidatePath("/admin/recipes/new");
  redirect(`/admin/recipes/new?status=${status}`);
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

  if (!rawText) finish("empty");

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

  try {
    await repo.create(submission);
  } catch {
    finish("error");
  }
  // Hendelse-trigging (ADR 0155/0158): varsle Routinens «kjør nå»-API så kjøringen starter uten
  // manuell hånd. Best-effort ETTER at innsendingen er trygt lagret. Vi AVVENTER varselet (bundet av
  // en 5 s timeout, kaster aldri) i stedet for å legge det i `after()`: på Vercel kan post-respons-
  // arbeid («after») fryses/forkastes når funksjonen avsluttes, så varselet ble aldri sendt. Ved å
  // avvente det her får vi også vite UTFALLET og kan vise admin i klartekst om varslingen virket –
  // uten at admin må lese serverlogger. Tidsplan-triggeren er uansett fallback (ingenting går tapt).
  const trigger = await triggerPipelineRun(`Ny oppskrift i innboksen (${submission.id})`);
  finish(
    trigger.outcome === "sent"
      ? "ok_sent"
      : trigger.outcome === "failed"
        ? "ok_failed"
        : "ok_unconfigured",
  );
}
