import "server-only";
import { revalidatePath } from "next/cache";
import {
  gapDimensionKey,
  type Clarification,
  type IngredientGapDimension,
} from "@etisk-mat/domain";
import { ruleAllowsEnvironmentHole, ruleAllowsNotApplicable } from "./gap-rules";
import {
  ACQUIRED_SELECTION,
  INGREDIENT_SELECTION,
  ediblePartFor,
  isNutritionLender,
  nutritionCandidates,
  usdaCandidates,
} from "@etisk-mat/matvaretabellen";
import { loadDecidedClarificationRules } from "@/lib/supabase/clarifications";
import {
  agentEnvironmentEvidence,
  describeEnvironmentLookup,
  isAgentEnvironmentFill,
  isSameAgentEnvironmentFill,
  isSameAgentWelfareFill,
} from "./agent-fill";
import type { GapFillOutcome, GapPort, OpenGap } from "@etisk-mat/agent-api";
import { computeIngredientGaps, type IngredientGap } from "@/data/ingredient-gaps";
import { loadCatalogueBasisStrict } from "@/data/published-ingredients";
import { loadReopenedGaps } from "@/data/recipe-readiness";
import { currentImpactFor } from "./current-impact";
import { currentMassFor } from "./current-mass";
import { currentNutritionFor } from "./current-nutrition";
import { getIngredientAdminEvidenceRepository } from "@/lib/supabase/ingredient-admin-evidence";
import { getIngredientWelfareSourceRepository } from "@/lib/supabase/ingredient-welfare-source";
import { isEnvironmentDocumentedHole } from "@etisk-mat/impact";
import { storeWelfareSource, welfareGapBlockedReason } from "@/lib/welfare-source-store";
import { fillPriceGap, priceGapBlockedReason, revertPriceFill } from "./gap-fill-price";
import {
  fillNutritionGap,
  loadNutritionFillBlocker,
  revertNutritionFill,
} from "./gap-fill-nutrition";

const ENVIRONMENT_HOLE_REASON =
  "Ærlig hull (ADR 0074): Poore & Nemecek har ingen forsvarlig kategori for krydder, urter, salt og vann. Agenter fyller det bare når en regel fra redaksjonen eksplisitt gir lov.";

/**
 * Hvorfor agenter ikke kan fylle dette hullet, eller null. Deterministisk, samme regler som lagringen.
 * Et ærlig miljøhull kan bare overstyres bevisst av et menneske (ADR 0074), med en avgjort regel som gir
 * lov til det (`fill_environment_hole`, ADR 0184).
 */
function agentBlockedReason(
  gap: IngredientGap,
  dimension: IngredientGapDimension,
  nutritionBlocked: (ingredientId: string) => string | null,
  rules: readonly Clarification[],
): string | null {
  if (dimension === "environment") {
    return isEnvironmentDocumentedHole(gap.name) && !ruleAllowsEnvironmentHole(rules, gap)
      ? ENVIRONMENT_HOLE_REASON
      : null;
  }
  if (dimension === "welfare") return welfareGapBlockedReason(gap, rules);
  if (dimension === "price") return priceGapBlockedReason(gap.ingredientId);
  if (dimension === "nutrition") return nutritionBlocked(gap.ingredientId);
  return null;
}

/**
 * Web-appens implementasjon av agent-API-ets «fyll hull» (ADR 0177, adminavvikling trinn A). Bruker
 * NØYAKTIG samme dekningsberegning som ingredienssiden og admin-oversikten (`computeIngredientGaps`), og
 * samme lagring som admin-godkjenningen: miljø blir P&N- eller AGRIBALYSE-bevis i `ingredient_admin_evidence`, dyrevelferd
 * blir kildedyr i registeret. Tallene bygges deterministisk fra versjonerte snapshots (prinsipp 9).
 */

async function loadOpenGaps(): Promise<OpenGap[]> {
  // Et hull som mangler i lista, er løst for den som leser den: oppgaven avbrytes. Derfor aldri en halv liste.
  const basis = await loadCatalogueBasisStrict();
  if (!basis) {
    throw new Error(
      "Grunnlaget for datahullene kunne ikke leses fra databasen. Prøv igjen om litt.",
    );
  }
  const [gaps, nutritionBlocked, holeRules] = await Promise.all([
    computeIngredientGaps(basis),
    loadNutritionFillBlocker(),
    loadDecidedClarificationRules(),
  ]);
  const reopened = await loadReopenedGaps(gaps);
  const open: OpenGap[] = [];
  for (const gap of gaps) {
    for (const dimension of gap.missing) {
      const openInRecipes = reopened.get(gapDimensionKey(gap.ingredientId, dimension));
      open.push({
        ingredientId: gap.ingredientId,
        slug: gap.slug,
        name: gap.name,
        category: gap.category,
        dimension,
        agentBlockedReason: agentBlockedReason(gap, dimension, nutritionBlocked, holeRules),
        ...(ruleAllowsNotApplicable(holeRules, { ...gap, dimension })
          ? { notApplicableAllowed: true }
          : {}),
        ...(openInRecipes ? { openInRecipes } : {}),
      });
    }
  }
  return open;
}

/** Korpus-ingrediensen (utlåneren) per matvarekode, så et treff som alt finnes, lånes i stedet. */
const lenderIdByFoodId = new Map(
  [...INGREDIENT_SELECTION, ...ACQUIRED_SELECTION]
    .filter((selection) => isNutritionLender(selection.ingredientId))
    .map((selection) => [selection.foodId, selection.ingredientId] as const),
);

function ediblePercentOf(foodId: string): number | null {
  const part = ediblePartFor(foodId);
  return part ? Math.round(part.fraction * 100) : null;
}

export function createWebGapPort(): GapPort {
  return {
    listOpenGaps: loadOpenGaps,

    currentNutrition: currentNutritionFor,

    currentImpact: currentImpactFor,

    currentMass: currentMassFor,

    async nutritionCandidates(query, source) {
      if (source === "usda") {
        const result = await usdaCandidates(query);
        return result.ok ? result : { ok: false, code: "unavailable", message: result.message };
      }
      const result = await nutritionCandidates(query);
      if (!result.ok) return { ok: false, code: "unavailable", message: result.message };
      return {
        ok: true,
        candidates: result.candidates.map((candidate) => ({
          foodId: candidate.foodId,
          foodName: candidate.foodName,
          lenderId: lenderIdByFoodId.get(candidate.foodId) ?? null,
          nutrientsPer100g: candidate.nutrientsPer100g,
          portions: candidate.portions,
          ediblePercent: ediblePercentOf(candidate.foodId),
        })),
      };
    },

    async fillGap({
      ingredientId,
      dimension,
      lookupKey,
      rationale,
      filledBy,
      searchTerm,
      nutritionMatch,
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
        const source = describeEnvironmentLookup(lookupKey);
        if (source === null) {
          return { ok: false, code: "invalid_lookup", message: "Ukjent produkt eller kategori." };
        }
        let items;
        try {
          items = agentEnvironmentEvidence(ingredientId, gap.name, lookupKey, rationale);
        } catch {
          return { ok: false, code: "invalid_lookup", message: "Ukjent produkt eller kategori." };
        }
        const repo = getIngredientAdminEvidenceRepository();
        if (!repo)
          return { ok: false, code: "unavailable", message: "Databasen er ikke tilgjengelig." };
        try {
          // Et hull kan ha klimatall fra før (#801). Tall en redaktør har lagt inn, erstattes aldri.
          const stored = (await repo.list()).filter(
            (item) => item.subjectId === ingredientId && item.dimension === dimension,
          );
          if (stored.length > 0 && !isAgentEnvironmentFill(stored)) {
            return {
              ok: false,
              code: "ineligible",
              message:
                "Ingrediensen har miljøtall lagt inn av en redaktør, men mangler økotoksisitet. Gi fra deg oppgaven med blocked.",
            };
          }
          await repo.replaceFor(ingredientId, dimension, items);
        } catch {
          return { ok: false, code: "error", message: "Klarte ikke å lagre. Prøv igjen." };
        }
        revalidatePath(`/ingredienser/${gap.slug}`);
        return {
          ok: true,
          stored: items.length,
          summary:
            `Klima- og miljøtall for «${gap.name}» fra ${source}.` +
            (items.some((item) => item.valueUnit === "biodiversity_risk")
              ? ""
              : " Avskogingsrisiko mangler: rubrikken har ingen regel for valget."),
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
          match: nutritionMatch ?? "proxy",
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
        return fillPriceGap({ ingredientId, lookupKey, rationale, filledBy, searchTerm });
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
