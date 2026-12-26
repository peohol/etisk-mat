"use server";

import { revalidatePath } from "next/cache";
import { IMAGE_DECISION_NOTE_MAX, ImageAltText } from "@etisk-mat/domain";
import { DECIDED_IN_APP } from "@/lib/admin-actor";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { revokeChatGptConnections } from "@/lib/supabase/agent-oauth";
import { getImageCandidateStore } from "@/lib/supabase/image-candidate";

/** Handlingene på bildesiden (#812). Dette er den eneste veien fra et forslag til et synlig bilde. */

const PAGE_PATH = "/admin/bilder";
const MAX_PER_CALL = 100;
/** Så mange bilder tas i bruk samtidig, så en stor bunke går raskt uten å belaste lagringen. */
const PARALLEL = 5;

const DATABASE_UNAVAILABLE = "Databasen er ikke tilgjengelig akkurat nå. Prøv igjen senere.";
const ALREADY_DECIDED = "Forslaget er alt avgjort. Last siden på nytt.";

export interface ImageApproval {
  id: string;
  altText: string;
  /** Bildet som var i bruk da siden ble vist, null når motivet ikke hadde bilde. */
  currentPath: string | null;
}

export interface ApprovalResult {
  approvedIds: string[];
  /** Hvorfor resten ikke ble godkjent, nøklet på forslagets id. */
  errors: Record<string, string>;
}

/** Godkjenner de valgte forslagene. Ett som feiler, stopper ikke de andre. */
export async function approveImages(approvals: ImageApproval[]): Promise<ApprovalResult> {
  await assertAdminAction();
  const result: ApprovalResult = { approvedIds: [], errors: {} };
  const batch = approvals.slice(0, MAX_PER_CALL);
  const store = getImageCandidateStore();
  if (!store) {
    for (const { id } of batch) result.errors[id] = DATABASE_UNAVAILABLE;
    return result;
  }

  let pending;
  try {
    pending = new Map((await store.list("pending", MAX_PER_CALL)).map((item) => [item.id, item]));
  } catch {
    for (const { id } of batch) result.errors[id] = DATABASE_UNAVAILABLE;
    return result;
  }

  async function approveOne(input: ImageApproval): Promise<string | null> {
    const altText = ImageAltText.safeParse(input.altText);
    if (!altText.success) return "Bildebeskrivelsen må ha mellom 5 og 200 tegn.";
    const candidate = pending!.get(input.id);
    if (!candidate) return ALREADY_DECIDED;
    try {
      const outcome = await store!.approve({
        candidate,
        altText: altText.data,
        expectedPath: input.currentPath,
        decidedBy: DECIDED_IN_APP,
      });
      if (outcome.ok) return null;
      return outcome.code === "image_changed"
        ? "Bildet som er i bruk, er byttet etter at du åpnet siden. Last siden på nytt og velg igjen."
        : ALREADY_DECIDED;
    } catch {
      return "Klarte ikke å ta bildet i bruk. Prøv igjen.";
    }
  }

  for (let start = 0; start < batch.length; start += PARALLEL) {
    await Promise.all(
      batch.slice(start, start + PARALLEL).map(async (approval) => {
        const error = await approveOne(approval);
        if (error === null) result.approvedIds.push(approval.id);
        else result.errors[approval.id] = error;
      }),
    );
  }
  revalidatePath(PAGE_PATH);
  revalidatePath("/admin");
  return result;
}

/** Forkaster ett forslag. Merknaden sendes til ChatGPT når motivet skal lages på nytt. */
export async function rejectImage(
  id: string,
  note: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  await assertAdminAction();
  const store = getImageCandidateStore();
  if (!store) return { ok: false, error: DATABASE_UNAVAILABLE };
  try {
    const outcome = await store.reject({
      id,
      note: note.trim().slice(0, IMAGE_DECISION_NOTE_MAX) || null,
      decidedBy: DECIDED_IN_APP,
    });
    if (!outcome.ok) return { ok: false, error: ALREADY_DECIDED };
  } catch {
    return { ok: false, error: "Klarte ikke å forkaste bildet. Prøv igjen." };
  }
  revalidatePath(PAGE_PATH);
  revalidatePath("/admin");
  return { ok: true };
}

/** Kobler fra ChatGPT med en gang. Forslagene som alt er sendt inn, blir liggende. */
export async function disconnectChatGpt(): Promise<void> {
  await assertAdminAction();
  const client = createSupabaseAdminClient();
  if (client) await revokeChatGptConnections(client);
  revalidatePath(PAGE_PATH);
}
