"use server";

import { revalidatePath } from "next/cache";
import { currentPriceSnapshots } from "@etisk-mat/domain";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getIngredientAdminEvidenceRepository } from "@/lib/supabase/ingredient-admin-evidence";
import { getIngredientPriceSnapshotRepository } from "@/lib/supabase/ingredient-price-snapshot";
import { agentEnvironmentLookupKey, isAgentEnvironmentFill } from "@/lib/agent-api/agent-fill";
import { cancelPendingFillReview } from "@/lib/agent-api/cancel-fill-review";
import { requeueRemovedFill } from "@/lib/agent-api/requeue-removed-fill";
import {
  decidePriceRemoval,
  executeAgentFillRemoval,
  isRemovableAgentFillDimension,
  removalReason,
  type AgentFillRemovalPlan,
  type AgentFillRemovalResult,
  type RemovedAgentFill,
  type RemovableAgentFillDimension,
} from "./agent-fill-removal";

export type AgentFillActionResult = AgentFillRemovalResult;

/**
 * Sjekker om agentens fylling for én dimensjon kan fjernes – BARE når det som gjelder nå er agentens egen
 * fylling, så data et menneske har lagt inn aldri fjernes herfra – og returnerer selve fjerningen som en
 * egen handling. Klima: bevisene slettes. Pris: versjonen redaktøren så (`expected`), trekkes tilbake
 * (historikken beholdes, ADR 0179), og forrige versjon eller det committede tallet gjelder. Begge er
 * idempotente: et nytt trykk etter en delvis feil fjerner ikke mer.
 */
const REMOVAL_PLANNERS: Record<
  RemovableAgentFillDimension,
  (
    ingredientId: string,
    expected: string | undefined,
    reason: string,
  ) => Promise<AgentFillRemovalPlan>
> = {
  async environment(ingredientId) {
    const repo = getIngredientAdminEvidenceRepository();
    if (!repo) return { kind: "refused", error: "Databasen er ikke tilgjengelig akkurat nå." };
    const stored = (await repo.list()).filter(
      (item) => item.subjectId === ingredientId && item.dimension === "environment",
    );
    // Allerede fjernet (f.eks. et nytt trykk etter at køen feilet): ingenting å gjøre.
    if (stored.length === 0) return { kind: "nothing_to_do" };
    if (!isAgentEnvironmentFill(stored)) {
      return {
        kind: "refused",
        error: "Klimatallene her er ikke lagt inn automatisk, så de kan ikke fjernes herfra.",
      };
    }
    return {
      kind: "remove",
      lookupKey: agentEnvironmentLookupKey(stored),
      apply: () => repo.deleteFor(ingredientId, "environment"),
    };
  },
  async price(ingredientId, expected, reason) {
    if (!expected) return { kind: "refused", error: "Last siden på nytt og prøv igjen." };
    const repo = getIngredientPriceSnapshotRepository();
    if (!repo) return { kind: "refused", error: "Databasen er ikke tilgjengelig akkurat nå." };
    const current = currentPriceSnapshots(await repo.listCurrent()).get(ingredientId);
    const decision = await decidePriceRemoval({
      current,
      expectedId: expected,
      expectedRetracted: () => repo.isRetracted(expected),
    });
    switch (decision) {
      case "retract":
        return {
          kind: "remove",
          lookupKey: current?.lookupKey ?? null,
          // `false` betyr at noen andre trakk den tilbake i mellomtiden – like greit.
          apply: async () => {
            await repo.retract(expected, reason);
          },
        };
      case "already_removed":
        return { kind: "nothing_to_do" };
      case "changed":
        return {
          kind: "refused",
          error: "Prisen er endret siden du åpnet siden. Last siden på nytt og se den nye prisen.",
        };
      case "not_agent":
        return {
          kind: "refused",
          error: "Prisen her er ikke lagt inn automatisk, så den kan ikke fjernes herfra.",
        };
    }
  },
};

/**
 * Redaktøren fjerner en verdi systemet la inn automatisk (ADR 0177, adminavvikling trinn A). ADMIN-only.
 * Er hullet åpent igjen, får agentkøen en ny oppgave med det forkastede valget og kommentaren, på samme
 * måte som når kontrollen underkjenner en fylling (`rejectedFillTask`). En ventende kontroll av fyllingen
 * avbrytes, men bare når noe faktisk fjernes.
 *
 * Feiler køen etter fjerningen, får redaktøren `removed` tilbake, og siden tegnes ikke på nytt, så
 * kommentaren står. Neste forsøk sender `removed` med og bestiller bare; det fjerner aldri noe, heller
 * ikke en verdi en agent har lagt inn i mellomtiden.
 */
export async function removeAgentFill(input: {
  ingredientId: string;
  slug: string;
  dimension: RemovableAgentFillDimension;
  /** Versjonen redaktøren så (pris: id-en til prisraden). */
  expected?: string;
  comment?: string;
  removed?: RemovedAgentFill;
}): Promise<AgentFillActionResult> {
  await assertAdminAction();
  const ingredientId = input.ingredientId.trim();
  if (ingredientId.length === 0) return { ok: false, error: "Mangler ingrediens." };
  // Inndata fra klienten er ikke til å stole på: bare kjente områder (aldri arvede objektnøkler).
  if (!isRemovableAgentFillDimension(input.dimension))
    return { ok: false, error: "Ukjent område." };
  const dimension = input.dimension;
  const reason = removalReason(input.comment);

  let removed = input.removed;
  if (!removed) {
    const removal = await removeStoredFill(ingredientId, dimension, input.expected, reason);
    if (!removal.ok) return removal;
    removed = { lookupKey: removal.lookupKey };
  }

  const requeued = await requeueRemovedFill({
    ingredientId,
    dimension,
    lookupKey: removed.lookupKey,
    reason,
  });
  if (!requeued) {
    return {
      ok: false,
      error: "Verdien er fjernet, men beskjeden kom ikke fram til systemet. Prøv igjen.",
      removed,
    };
  }
  revalidatePath(`/ingredienser/${input.slug}`);
  revalidatePath("/admin/gaps");
  return { ok: true };
}

/** Selve fjerningen: sjekk, avbryt ventende kontroll, fjern. Gir valget som ble fjernet. */
async function removeStoredFill(
  ingredientId: string,
  dimension: RemovableAgentFillDimension,
  expected: string | undefined,
  reason: string,
): Promise<{ ok: true; lookupKey: string | null } | { ok: false; error: string }> {
  let plan: AgentFillRemovalPlan;
  try {
    plan = await REMOVAL_PLANNERS[dimension](ingredientId, expected?.trim() || undefined, reason);
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne verdien. Prøv igjen." };
  }
  const result = await executeAgentFillRemoval(plan, () =>
    cancelPendingFillReview(ingredientId, dimension, "Fylling fjernet av redaktør."),
  );
  if (!result.ok) return result;
  return { ok: true, lookupKey: plan.kind === "remove" ? plan.lookupKey : null };
}
