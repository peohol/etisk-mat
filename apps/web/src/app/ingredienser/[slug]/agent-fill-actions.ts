"use server";

import { revalidatePath } from "next/cache";
import { currentPriceSnapshots } from "@etisk-mat/domain";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getIngredientAdminEvidenceRepository } from "@/lib/supabase/ingredient-admin-evidence";
import { getIngredientPriceSnapshotRepository } from "@/lib/supabase/ingredient-price-snapshot";
import {
  getIngredientGapHintRepository,
  loadGapHintsForIngredient,
} from "@/lib/supabase/ingredient-gap-hint";
import { isAgentEnvironmentFill } from "@/lib/agent-api/agent-fill";
import { cancelPendingFillReview } from "@/lib/agent-api/cancel-fill-review";
import {
  decidePriceRemoval,
  executeAgentFillRemoval,
  isRemovableAgentFillDimension,
  type AgentFillRemovalPlan,
  type AgentFillRemovalResult,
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
  (ingredientId: string, expected: string | undefined) => Promise<AgentFillRemovalPlan>
> = {
  async environment(ingredientId) {
    const repo = getIngredientAdminEvidenceRepository();
    if (!repo) return { kind: "refused", error: "Databasen er ikke tilgjengelig akkurat nå." };
    const stored = (await repo.list()).filter(
      (item) => item.subjectId === ingredientId && item.dimension === "environment",
    );
    // Allerede fjernet (f.eks. et nytt trykk etter at kommentaren feilet): ingenting å gjøre.
    if (stored.length === 0) return { kind: "nothing_to_do" };
    if (!isAgentEnvironmentFill(stored)) {
      return {
        kind: "refused",
        error: "Klimatallene her er ikke lagt inn automatisk, så de kan ikke fjernes herfra.",
      };
    }
    return { kind: "remove", apply: () => repo.deleteFor(ingredientId, "environment") };
  },
  async price(ingredientId, expected) {
    if (!expected) return { kind: "refused", error: "Last siden på nytt og prøv igjen." };
    const repo = getIngredientPriceSnapshotRepository();
    if (!repo) return { kind: "refused", error: "Databasen er ikke tilgjengelig akkurat nå." };
    const decision = await decidePriceRemoval({
      current: currentPriceSnapshots(await repo.listCurrent()).get(ingredientId),
      expectedId: expected,
      expectedRetracted: () => repo.isRetracted(expected),
    });
    switch (decision) {
      case "retract":
        return {
          kind: "remove",
          // `false` betyr at noen andre trakk den tilbake i mellomtiden – like greit.
          apply: async () => {
            await repo.retract(expected, "Fjernet av redaktør.");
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
 * En ev. kommentar lagres på hullet, så neste automatiske forsøk tar hensyn til den (og den uavhengige
 * kontrollen ser den). En ventende kontroll av fyllingen avbrytes – men bare når noe faktisk fjernes.
 */
export async function removeAgentFill(input: {
  ingredientId: string;
  slug: string;
  dimension: RemovableAgentFillDimension;
  /** Versjonen redaktøren så (pris: id-en til prisraden). */
  expected?: string;
  comment?: string;
}): Promise<AgentFillActionResult> {
  await assertAdminAction();
  const ingredientId = input.ingredientId.trim();
  if (ingredientId.length === 0) return { ok: false, error: "Mangler ingrediens." };
  // Inndata fra klienten er ikke til å stole på: bare kjente områder (aldri arvede objektnøkler).
  if (!isRemovableAgentFillDimension(input.dimension))
    return { ok: false, error: "Ukjent område." };
  const dimension = input.dimension;

  let plan: AgentFillRemovalPlan;
  try {
    plan = await REMOVAL_PLANNERS[dimension](ingredientId, input.expected?.trim() || undefined);
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne verdien. Prøv igjen." };
  }
  const removed = await executeAgentFillRemoval(plan, () =>
    cancelPendingFillReview(ingredientId, dimension, "Fylling fjernet av redaktør."),
  );
  if (!removed.ok) return removed;

  const revalidate = () => {
    revalidatePath(`/ingredienser/${input.slug}`);
    revalidatePath("/admin/gaps");
  };

  const comment = input.comment?.trim();
  if (comment) {
    const user = await getAuthenticatedUser();
    try {
      // Behold en ev. kildelenke som alt ligger på hullet (upsert ville ellers satt den til NULL).
      const existing = (await loadGapHintsForIngredient(ingredientId)).get(dimension);
      await getIngredientGapHintRepository()?.upsert({
        ingredientId,
        dimension,
        status: "submitted",
        comment,
        ...(existing?.sourceUrl ? { sourceUrl: existing.sourceUrl } : {}),
        ...(user?.email ? { submittedBy: user.email } : {}),
      });
    } catch {
      revalidate();
      return {
        ok: false,
        error: "Verdien er fjernet, men kommentaren ble ikke lagret. Skriv den på nytt i kortet.",
      };
    }
  }

  revalidate();
  return { ok: true };
}
