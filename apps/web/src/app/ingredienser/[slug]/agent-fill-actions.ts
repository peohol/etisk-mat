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
  isRemovableAgentFillDimension,
  type RemovableAgentFillDimension,
} from "./agent-fill-removal";

export type AgentFillActionResult = { ok: true } | { ok: false; error: string };

type RemoveOutcome = { ok: true } | { ok: false; error: string };

/**
 * Fjerner agentens fylling for én dimensjon – BARE når det som gjelder nå er agentens egen fylling, så
 * data et menneske har lagt inn aldri fjernes herfra. Klima: bevisene slettes. Pris: versjonen redaktøren
 * så (`expected`), trekkes tilbake (historikken beholdes, ADR 0179), og forrige versjon eller det
 * committede tallet gjelder. Begge er idempotente: et nytt trykk etter en delvis feil fjerner ikke mer.
 */
const REMOVERS: Record<
  RemovableAgentFillDimension,
  (ingredientId: string, expected: string | undefined) => Promise<RemoveOutcome>
> = {
  async environment(ingredientId) {
    const repo = getIngredientAdminEvidenceRepository();
    if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig akkurat nå." };
    const stored = (await repo.list()).filter(
      (item) => item.subjectId === ingredientId && item.dimension === "environment",
    );
    // Allerede fjernet (f.eks. et nytt trykk etter at kommentaren feilet): ingenting å gjøre.
    if (stored.length === 0) return { ok: true };
    if (!isAgentEnvironmentFill(stored)) {
      return {
        ok: false,
        error: "Klimatallene her er ikke lagt inn automatisk, så de kan ikke fjernes herfra.",
      };
    }
    await repo.deleteFor(ingredientId, "environment");
    return { ok: true };
  },
  async price(ingredientId, expected) {
    if (!expected) return { ok: false, error: "Last siden på nytt og prøv igjen." };
    const repo = getIngredientPriceSnapshotRepository();
    if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig akkurat nå." };
    const decision = await decidePriceRemoval({
      current: currentPriceSnapshots(await repo.listCurrent()).get(ingredientId),
      expectedId: expected,
      expectedRetracted: () => repo.isRetracted(expected),
    });
    switch (decision) {
      case "retract":
        // `false` betyr at noen andre trakk den tilbake i mellomtiden – like greit.
        await repo.retract(expected, "Fjernet av redaktør.");
        return { ok: true };
      case "already_removed":
        return { ok: true };
      case "changed":
        return {
          ok: false,
          error: "Prisen er endret siden du åpnet siden. Last siden på nytt og se den nye prisen.",
        };
      case "not_agent":
        return {
          ok: false,
          error: "Prisen her er ikke lagt inn automatisk, så den kan ikke fjernes herfra.",
        };
    }
  },
};

/**
 * Redaktøren fjerner en verdi systemet la inn automatisk (ADR 0177, adminavvikling trinn A). ADMIN-only.
 * En ev. kommentar lagres på hullet, så neste automatiske forsøk tar hensyn til den (og den uavhengige
 * kontrollen ser den). En ventende kontroll av fyllingen avbrytes, så en ny fylling får sin egen.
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
  if (!isRemovableAgentFillDimension(input.dimension)) return { ok: false, error: "Ukjent område." };
  const remove = REMOVERS[input.dimension];

  // Avbryt den ventende kontrollen FØR verdien fjernes. Da er et nytt trykk alltid trygt: feiler
  // avbrytingen, er ingenting fjernet; feiler fjerningen, er bare kontrollen avbrutt. Motsatt rekkefølge
  // ville latt et nytt trykk trekke tilbake enda en (eldre) automatisk pris.
  if (!(await cancelPendingFillReview(ingredientId, input.dimension, "Fylling fjernet av redaktør."))) {
    return {
      ok: false,
      error: "Systemet er opptatt akkurat nå, så ingenting ble fjernet. Prøv igjen om litt.",
    };
  }

  try {
    const removed = await remove(ingredientId, input.expected?.trim() || undefined);
    if (!removed.ok) return removed;
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne verdien. Prøv igjen." };
  }

  const revalidate = () => {
    revalidatePath(`/ingredienser/${input.slug}`);
    revalidatePath("/admin/gaps");
  };

  const comment = input.comment?.trim();
  if (comment) {
    const user = await getAuthenticatedUser();
    try {
      // Behold en ev. kildelenke som alt ligger på hullet (upsert ville ellers satt den til NULL).
      const existing = (await loadGapHintsForIngredient(ingredientId)).get(input.dimension);
      await getIngredientGapHintRepository()?.upsert({
        ingredientId,
        dimension: input.dimension,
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
