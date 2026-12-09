import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Avbryt en ventende uavhengig kontroll av en agentfylling når en redaktør har endret eller fjernet
 * verdien selv (ADR 0177). Kontrollen gjelder da noe som ikke finnes lenger; blir den stående, ville en
 * ny agentfylling gjenbrukt den gamle kontrolloppgaven med gammel payload (dedup per gjenstand), og den
 * nye fyllingen ble aldri kontrollert. Returnerer false hvis avbruddet ikke kunne gjøres.
 */
export async function cancelPendingFillReview(
  ingredientId: string,
  dimension: string,
  reason: string,
): Promise<boolean> {
  const client = createSupabaseAdminClient();
  if (!client) return false;
  try {
    const { error } = await client.rpc("agent_cancel_subject_tasks", {
      p_kind: "quality_check",
      p_subject_type: "ingredient",
      p_subject_id: ingredientId,
      p_subject_detail: dimension,
      p_reason: reason,
    });
    return !error;
  } catch {
    return false;
  }
}

/** Som over, men for redaktørhandlinger der selve endringen alt er lagret: feil logges, kastes ikke. */
export async function cancelPendingFillReviewOrLog(
  ingredientId: string,
  dimension: string,
  reason: string,
): Promise<void> {
  if (!(await cancelPendingFillReview(ingredientId, dimension, reason))) {
    console.error(
      `Klarte ikke å avbryte ventende kontroll for ${ingredientId}/${dimension} etter redaktørendring.`,
    );
  }
}
