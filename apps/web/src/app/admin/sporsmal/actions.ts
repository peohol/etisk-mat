"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  CLARIFICATION_ANSWER_MAX,
  CLARIFICATION_COMMENT_MAX,
  clarificationAnswerText,
} from "@etisk-mat/domain";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getClarificationPort } from "@/lib/supabase/clarifications";

const PAGE_PATH = "/admin/sporsmal";

/** Hvem som står bak et svar gitt i appen (sporbarhet uten personopplysninger). */
const DECIDED_IN_APP = "Administrator i appen";

/** Felles avslutning: revalidér siden og hopp tilbake med status-flagg for banneret. */
function finish(status: string, unblocked = 0): never {
  revalidatePath(PAGE_PATH);
  revalidatePath("/admin");
  redirect(`${PAGE_PATH}?status=${status}${unblocked > 0 ? `&satt-i-gang=${unblocked}` : ""}`);
}

/**
 * Svar på et faglig spørsmål fra agentene (ADR 0182). Admin trykker på ett av svarvalgene, eventuelt med
 * en merknad, eller skriver svaret med egne ord. Svaret blir en avgjørelse agentene følger, og oppgaver
 * som ventet på svaret settes i gang igjen. Alt avgjøres og lagres i én databasefunksjon.
 */
export async function answerClarification(formData: FormData): Promise<void> {
  await assertAdminAction();
  const id = String(formData.get("clarificationId") ?? "").trim();
  const optionRaw = String(formData.get("option") ?? "").trim();
  const comment = String(formData.get("comment") ?? "").trim();

  const port = getClarificationPort();
  if (!port) finish("nostore");
  if (!id) finish("error");

  const chosenOption = optionRaw === "" ? null : Number(optionRaw);
  if (chosenOption === null && comment.length < 5) finish("empty");
  if (comment.length > CLARIFICATION_COMMENT_MAX) finish("toolong");

  let outcome = "error";
  let unblocked = 0;
  try {
    const item = await port!.get(id);
    if (!item || item.status !== "open") {
      outcome = "gone";
    } else if (
      chosenOption !== null &&
      (!Number.isInteger(chosenOption) || chosenOption < 0 || chosenOption >= item.options.length)
    ) {
      outcome = "error";
    } else if (
      clarificationAnswerText(item.options, chosenOption, comment).length > CLARIFICATION_ANSWER_MAX
    ) {
      outcome = "toolong";
    } else {
      const decided = await port!.decide(null, {
        id,
        answer: clarificationAnswerText(item.options, chosenOption, comment),
        chosenOption,
        decidedBy: DECIDED_IN_APP,
      });
      if (decided.ok) {
        outcome = "ok";
        unblocked = decided.value.unblockedTaskIds.length;
      } else {
        outcome = decided.code === "not_open" ? "gone" : "error";
      }
    }
  } catch {
    outcome = "error";
  }
  finish(outcome, unblocked);
}
