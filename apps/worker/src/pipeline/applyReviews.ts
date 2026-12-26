import type { IngredientReviewDecision } from "@etisk-mat/domain";

/**
 * Realiserer admins ingrediens-review-beslutninger (ADR 0066/0067) på korpuset: den RENE planleggeren.
 *
 * «Supabase som fasit, filer som innboks»: beslutningene bor i Supabase, mens ingrediens-utkastene og
 * oppskriftsutkastene bor i fil-køen. Denne funksjonen tar begge deler og regner ut HVA som må skje –
 * uten å røre filsystem eller nettverk – så den er fullt testbar. CLI-laget gjør selve I/O-en.
 *
 *   - approved_new   → utkastet beholdes som en ny kanonisk ingrediens (ingen filendring).
 *   - matched_existing → oppskriftslinjer som peker på utkastet, pekes om til match-målet, og utkastet
 *                        fjernes (slått sammen). Målet er korpuset eller et utkast godkjent som nytt;
 *                        ugyldig/ukjent match-mål hoppes over (advarsel).
 *   - rejected       → utkastet fjernes når ingen oppskrift bruker det. Er det fortsatt i bruk, blir
 *                        både utkast og beslutning stående (advarsel) – ellers ville oppskriften pekt på
 *                        en ingrediens som ikke finnes.
 *
 * Beslutninger for id-er som ikke lenger er aktive utkast (allerede anvendt/fjernet) hoppes over, så
 * jobben er idempotent.
 */

/** En oppskrift redusert til det planleggeren trenger: id + ingrediens-id-ene den bruker. */
export interface RecipeIngredientRefs {
  id: string;
  ingredientIds: readonly string[];
}

export interface ReviewApplicationPlan {
  /** Utkast godkjent som nye kanoniske ingredienser (beholdes). */
  approvedIds: string[];
  /** Sammenslåinger: utkast → eksisterende kanonisk ingrediens. */
  merges: { draftId: string; targetId: string }[];
  /** Avviste utkast. */
  rejectedIds: string[];
  /** Utkast-filer som skal slettes (sammenslåtte + avviste). */
  removeDraftIds: string[];
  /** Oppskrifter som må få ingrediens-id-er pekt om (kun ved sammenslåing). */
  recipeRemap: { recipeId: string; remap: Record<string, string> }[];
  /** Ikke-blokkerende advarsler (avvist ingrediens fortsatt i bruk e.l.). */
  warnings: string[];
  /** Beslutninger som ble hoppet over, med grunn. */
  skipped: { ingredientId: string; reason: string }[];
}

export interface PlanReviewApplicationInput {
  /** Id-ene til de aktive ingrediens-utkastene (fil-køen, ingredients/). */
  draftIds: readonly string[];
  /** Oppskriftsutkastene (recipes/) redusert til id + ingrediens-referanser. */
  recipes: readonly RecipeIngredientRefs[];
  /** Admins beslutninger (Supabase). */
  decisions: readonly IngredientReviewDecision[];
  /** Gyldige match-mål: det kanoniske korpuset (Matvaretabellen-importen). */
  canonicalIds: ReadonlySet<string>;
}

export function planReviewApplication(input: PlanReviewApplicationInput): ReviewApplicationPlan {
  const draftSet = new Set(input.draftIds);
  const approvedIds: string[] = [];
  const rejectedIds: string[] = [];
  const skipped: { ingredientId: string; reason: string }[] = [];
  const warnings: string[] = [];
  const mergeById = new Map<string, string>();
  // Et utkast godkjent som ny ingrediens er også et gyldig mål (ADR 0180): agentene kan slå et senere
  // utkast med samme navn sammen med det.
  const approvedDrafts = new Set(
    input.decisions
      .filter(
        (decision) => decision.decision === "approved_new" && draftSet.has(decision.ingredientId),
      )
      .map((decision) => decision.ingredientId),
  );

  for (const decision of input.decisions) {
    const id = decision.ingredientId;
    if (!draftSet.has(id)) {
      skipped.push({
        ingredientId: id,
        reason: "ikke et aktivt utkast (allerede anvendt eller fjernet)",
      });
      continue;
    }
    if (decision.decision === "approved_new") {
      approvedIds.push(id);
    } else if (decision.decision === "rejected") {
      rejectedIds.push(id);
    } else {
      // matched_existing
      const target = decision.matchedIngredientId;
      if (!target || (!input.canonicalIds.has(target) && !approvedDrafts.has(target))) {
        skipped.push({ ingredientId: id, reason: `ukjent match-mål «${target ?? "(mangler)"}»` });
        warnings.push(
          `Sammenslåing av ${id} hoppet over: match-målet «${target ?? "(mangler)"}» finnes ikke i korpuset.`,
        );
        continue;
      }
      mergeById.set(id, target);
    }
  }

  const merges = [...mergeById.entries()].map(([draftId, targetId]) => ({ draftId, targetId }));
  const rejectedSet = new Set(rejectedIds);
  const usedIds = new Set(input.recipes.flatMap((recipe) => recipe.ingredientIds));
  const removeDraftIds = [
    ...merges.map((m) => m.draftId),
    ...rejectedIds.filter((id) => !usedIds.has(id)),
  ];

  const recipeRemap: { recipeId: string; remap: Record<string, string> }[] = [];
  for (const recipe of input.recipes) {
    const remap: Record<string, string> = {};
    for (const ingredientId of recipe.ingredientIds) {
      const target = mergeById.get(ingredientId);
      if (target) remap[ingredientId] = target;
      if (rejectedSet.has(ingredientId)) {
        warnings.push(
          `Oppskrift ${recipe.id} bruker den avviste ingrediensen ${ingredientId}, så utkastet blir stående til linjen er fjernet eller erstattet.`,
        );
      }
    }
    if (Object.keys(remap).length > 0) recipeRemap.push({ recipeId: recipe.id, remap });
  }

  return { approvedIds, merges, rejectedIds, removeDraftIds, recipeRemap, warnings, skipped };
}
