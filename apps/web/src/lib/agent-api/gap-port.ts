import "server-only";
import { revalidatePath } from "next/cache";
import type { IngredientGapDimension } from "@etisk-mat/domain";
import {
  ruleAllowsEnvironmentHole,
  ruleAllowsForeignDairyProxy,
  ruleAllowsNotApplicable,
} from "./gap-rules";
import {
  ACQUIRED_SELECTION,
  INGREDIENT_SELECTION,
  isNutritionLender,
  nutritionCandidates,
} from "@etisk-mat/matvaretabellen";
import { loadDecidedClarificationRules } from "@/lib/supabase/clarifications";
import {
  agentEnvironmentEvidence,
  isSameAgentEnvironmentFill,
  isSameAgentWelfareFill,
} from "./agent-fill";
import type { GapFillOutcome, GapPort, OpenGap } from "@etisk-mat/agent-api";
import { computeIngredientGaps } from "@/data/ingredient-gaps";
import { currentNutritionFor } from "./current-nutrition";
import {
  getIngredientGapHintRepository,
  loadIngredientGapHints,
} from "@/lib/supabase/ingredient-gap-hint";
import { getIngredientAdminEvidenceRepository } from "@/lib/supabase/ingredient-admin-evidence";
import { getIngredientWelfareSourceRepository } from "@/lib/supabase/ingredient-welfare-source";
import { isEnvironmentDocumentedHole } from "@etisk-mat/impact";
import { storeWelfareSource, welfareSourceIneligibility } from "@/lib/welfare-source-store";
import { fillPriceGap, priceGapBlockedReason, revertPriceFill } from "./gap-fill-price";
import {
  fillNutritionGap,
  loadNutritionFillBlocker,
  revertNutritionFill,
} from "./gap-fill-nutrition";

const ENVIRONMENT_HOLE_REASON =
  "Ærlig hull (ADR 0074): Poore & Nemecek har ingen forsvarlig kategori for krydder, urter, salt, smør/margarin og vann. Agenter fyller det ikke uten at en redaktør har bedt om det i en kommentar på hullet, eller en regel fra redaksjonen eksplisitt gir lov.";

/**
 * Hvorfor agenter ikke kan fylle dette hullet, eller null. Deterministisk, samme regler som lagringen.
 * Et ærlig miljøhull kan bare overstyres bevisst av et menneske (ADR 0074): har en redaktør lagt en
 * kommentar på hullet, er det redaktørens bestilling, og agenten kan følge den (kontrolløren vurderer).
 */
function agentBlockedReason(
  ingredientId: string,
  name: string,
  dimension: IngredientGapDimension,
  editorComment: string | null | undefined,
  nutritionBlocked: (ingredientId: string) => string | null,
  ruleAllowsHole: boolean,
  foreignDairyProxyAllowed: boolean,
): string | null {
  if (dimension === "environment") {
    const editorAsked = Boolean(editorComment?.trim());
    return isEnvironmentDocumentedHole(name) && !editorAsked && !ruleAllowsHole
      ? ENVIRONMENT_HOLE_REASON
      : null;
  }
  if (dimension === "welfare") {
    return welfareSourceIneligibility(ingredientId, { foreignDairyProxyAllowed });
  }
  if (dimension === "price") return priceGapBlockedReason(ingredientId);
  if (dimension === "nutrition") return nutritionBlocked(ingredientId);
  return null;
}

/**
 * Web-appens implementasjon av agent-API-ets «fyll hull» (ADR 0177, adminavvikling trinn A). Bruker
 * NØYAKTIG samme dekningsberegning som ingredienssiden og admin-oversikten (`computeIngredientGaps`), og
 * samme lagring som admin-godkjenningen: miljø blir P&N-bevis i `ingredient_admin_evidence`, dyrevelferd
 * blir kildedyr i registeret. Tallene bygges deterministisk fra versjonerte snapshots (prinsipp 9).
 */

function hintKey(ingredientId: string, dimension: string): string {
  return `${ingredientId}::${dimension}`;
}

async function loadOpenGaps(): Promise<OpenGap[]> {
  const [gaps, hints, nutritionBlocked, holeRules] = await Promise.all([
    computeIngredientGaps(),
    loadIngredientGapHints(),
    loadNutritionFillBlocker(),
    loadDecidedClarificationRules(),
  ]);
  const hintByKey = new Map(
    hints.map((hint) => [hintKey(hint.ingredientId, hint.dimension), hint]),
  );
  const open: OpenGap[] = [];
  for (const gap of gaps) {
    for (const dimension of gap.missing) {
      const hint = hintByKey.get(hintKey(gap.ingredientId, dimension));
      // Et hull en redaktør har skjult som ikke relevant, er ikke arbeid for agentene.
      if (hint?.status === "dismissed") continue;
      open.push({
        ingredientId: gap.ingredientId,
        slug: gap.slug,
        name: gap.name,
        category: gap.category,
        dimension,
        hint: hint ? { comment: hint.comment ?? null, sourceUrl: hint.sourceUrl ?? null } : null,
        agentBlockedReason: agentBlockedReason(
          gap.ingredientId,
          gap.name,
          dimension,
          hint?.comment,
          nutritionBlocked,
          dimension === "environment" && ruleAllowsEnvironmentHole(holeRules, gap),
          dimension === "welfare" && ruleAllowsForeignDairyProxy(holeRules, gap),
        ),
        ...(ruleAllowsNotApplicable(holeRules, { ...gap, dimension })
          ? { notApplicableAllowed: true }
          : {}),
      });
    }
  }
  return open;
}

async function closeHint(ingredientId: string, dimension: IngredientGapDimension): Promise<void> {
  try {
    await getIngredientGapHintRepository()?.delete(ingredientId, dimension);
  } catch {
    // Kosmetisk: dataen er lagret, så hullet forsvinner uansett fra oversikten.
  }
}

/** Korpus-ingrediensen (utlåneren) per matvarekode, så et treff som alt finnes, lånes i stedet. */
const lenderIdByFoodId = new Map(
  [...INGREDIENT_SELECTION, ...ACQUIRED_SELECTION]
    .filter((selection) => isNutritionLender(selection.ingredientId))
    .map((selection) => [selection.foodId, selection.ingredientId] as const),
);

export function createWebGapPort(): GapPort {
  return {
    listOpenGaps: loadOpenGaps,

    currentNutrition: currentNutritionFor,

    async nutritionCandidates(query) {
      const result = await nutritionCandidates(query);
      if (!result.ok) return { ok: false, code: "unavailable", message: result.message };
      return {
        ok: true,
        candidates: result.candidates.map((candidate) => ({
          foodId: candidate.foodId,
          foodName: candidate.foodName,
          lenderId: lenderIdByFoodId.get(candidate.foodId) ?? null,
        })),
      };
    },

    async fillGap({
      ingredientId,
      dimension,
      lookupKey,
      rationale,
      filledBy,
    }): Promise<GapFillOutcome> {
      // Mål dekningen på nytt rett før skriving: et hull som er fylt i mellomtiden skal ikke overskrives.
      const gap = (await loadOpenGaps()).find(
        (candidate) => candidate.ingredientId === ingredientId && candidate.dimension === dimension,
      );
      if (!gap) {
        return {
          ok: false,
          code: "already_covered",
          message:
            "Hullet finnes ikke lenger (dataen er på plass eller ingrediensen er borte). Lever oppgaven som løst.",
        };
      }

      if (dimension === "environment") {
        if (gap.agentBlockedReason) {
          return { ok: false, code: "ineligible", message: gap.agentBlockedReason };
        }
        let items;
        try {
          items = agentEnvironmentEvidence(ingredientId, gap.name, lookupKey, rationale);
        } catch {
          return { ok: false, code: "invalid_lookup", message: "Ukjent produktkategori." };
        }
        const repo = getIngredientAdminEvidenceRepository();
        if (!repo)
          return { ok: false, code: "unavailable", message: "Databasen er ikke tilgjengelig." };
        try {
          await repo.replaceFor(ingredientId, dimension, items);
        } catch {
          return { ok: false, code: "error", message: "Klarte ikke å lagre. Prøv igjen." };
        }
        await closeHint(ingredientId, dimension);
        revalidatePath(`/ingredienser/${gap.slug}`);
        return {
          ok: true,
          stored: items.length,
          summary: `Klima- og miljøtall for «${gap.name}» fra Poore & Nemecek-kategorien «${lookupKey}».`,
        };
      }

      if (dimension === "welfare") {
        // Hullmålingen over har allerede lest reglene: et importert meieri er bare fyllbart (ingen
        // blokkeringsgrunn) når en avgjort regel gir stedfortreder-lov (ADR 0190 pkt. 7).
        const result = await storeWelfareSource(
          { ingredientId, sourceAnimal: lookupKey, rationale },
          { foreignDairyProxyAllowed: gap.agentBlockedReason === null },
        );
        if (!result.ok) return { ok: false, code: result.code, message: result.error };
        await closeHint(ingredientId, dimension);
        revalidatePath(`/ingredienser/${gap.slug}`);
        return {
          ok: true,
          stored: 1,
          summary: `Dyrevelferd for «${gap.name}» vurdert ut fra kildedyret «${result.sourceAnimal}».`,
        };
      }

      if (dimension === "nutrition") {
        const result = await fillNutritionGap({
          ingredientId,
          name: gap.name,
          lenderId: lookupKey,
          rationale,
          filledBy: filledBy ?? "agent-api",
        });
        if (result.ok) revalidatePath(`/ingredienser/${gap.slug}`);
        return result;
      }

      if (dimension === "price") {
        if (gap.agentBlockedReason) {
          return { ok: false, code: "ineligible", message: gap.agentBlockedReason };
        }
        const filled = await fillPriceGap({ ingredientId, lookupKey, rationale, filledBy });
        if (filled.ok) await closeHint(ingredientId, dimension);
        return filled;
      }

      return {
        ok: false,
        code: "not_fillable",
        message: "Denne typen hull kan ikke fylles av agenter ennå.",
      };
    },

    async revertFill({ ingredientId, dimension, lookupKey, rationale }) {
      const changed = {
        ok: false as const,
        code: "changed_since_fill" as const,
        message:
          "Det som er lagret nå, er ikke agentens fylling (endret eller lagt inn av andre). Ingenting er fjernet; gi fra deg oppgaven med blocked.",
      };
      try {
        if (dimension === "environment") {
          const repo = getIngredientAdminEvidenceRepository();
          if (!repo)
            return { ok: false, code: "unavailable", message: "Databasen er ikke tilgjengelig." };
          const stored = (await repo.list()).filter(
            (item) => item.subjectId === ingredientId && item.dimension === dimension,
          );
          // Ingenting lagret: allerede fjernet (f.eks. av redaktøren), så underkjenningen kan fullføres.
          if (stored.length > 0) {
            if (!isSameAgentEnvironmentFill(stored, ingredientId, lookupKey, rationale))
              return changed;
            await repo.deleteFor(ingredientId, dimension);
          }
        } else if (dimension === "welfare") {
          const repo = getIngredientWelfareSourceRepository();
          if (!repo)
            return { ok: false, code: "unavailable", message: "Databasen er ikke tilgjengelig." };
          const stored = (await repo.list()).find((source) => source.ingredientId === ingredientId);
          if (stored) {
            if (!isSameAgentWelfareFill(stored, lookupKey, rationale)) return changed;
            await repo.delete(ingredientId);
          }
        } else if (dimension === "nutrition") {
          const reverted = await revertNutritionFill({
            ingredientId,
            lenderId: lookupKey,
            rationale,
          });
          if (!reverted.ok) return reverted;
        } else if (dimension === "price") {
          const reverted = await revertPriceFill({ ingredientId, lookupKey, rationale });
          if (!reverted.ok) return reverted;
        } else {
          return {
            ok: false,
            code: "not_fillable",
            message: "Denne typen hull fylles ikke av agenter.",
          };
        }
      } catch {
        return { ok: false, code: "error", message: "Klarte ikke å fjerne fyllingen. Prøv igjen." };
      }
      revalidatePath("/ingredienser", "layout");
      return { ok: true };
    },
  };
}
