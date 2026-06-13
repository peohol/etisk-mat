import { Recipe, type IngredientReviewDecision } from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import {
  SupabaseIngredientReviewDecisionRepository,
  createSupabaseServerClient,
} from "@etisk-mat/repository";
import { planReviewApplication, type ReviewApplicationPlan } from "./applyReviews";
import {
  deleteIngredientDraft,
  ensurePipelineDirs,
  listImportedRecipes,
  listIngredientDrafts,
  updateImportedRecipe,
} from "./fileStores";

/**
 * CLI-laget for å REALISERE admins ingrediens-review-beslutninger på fil-korpuset (ADR 0067).
 *
 * Henter beslutningene fra Supabase («fasit»), leser ingrediens-/oppskriftsutkastene fra fil-køen
 * («innboks»), planlegger deterministisk (planReviewApplication), og anvender: peker oppskriftslinjer
 * om ved sammenslåing og sletter sammenslåtte/avviste utkast. `--dry-run` viser planen uten å skrive.
 */

export interface ApplyReviewsResult {
  ok: boolean;
  message: string;
}

export interface ApplyReviewsOptions {
  /** Vis planen uten å endre noe. */
  dryRun?: boolean;
  /** Overstyrbar kilde for beslutninger (test). Default: Supabase via service-role. */
  loadDecisions?: () => Promise<IngredientReviewDecision[]>;
}

async function loadDecisionsFromSupabase(): Promise<IngredientReviewDecision[]> {
  const client = createSupabaseServerClient(); // kaster hvis SUPABASE_URL/SERVICE_ROLE_KEY mangler
  return SupabaseIngredientReviewDecisionRepository.fromSupabaseClient(client).list();
}

function formatPlan(plan: ReviewApplicationPlan, dryRun: boolean): string {
  const lines = [
    dryRun ? "TØRRKJØRING – ingenting er endret:" : "Review-beslutninger anvendt:",
    `  Godkjent som ny: ${plan.approvedIds.length}`,
    `  Slått sammen: ${plan.merges.length}${plan.merges.length ? ` (${plan.merges.map((m) => `${m.draftId}→${m.targetId}`).join(", ")})` : ""}`,
    `  Avvist: ${plan.rejectedIds.length}${plan.rejectedIds.length ? ` (${plan.rejectedIds.join(", ")})` : ""}`,
    `  Utkast fjernet: ${plan.removeDraftIds.length}`,
    `  Oppskrifter pekt om: ${plan.recipeRemap.length}${plan.recipeRemap.length ? ` (${plan.recipeRemap.map((r) => r.recipeId).join(", ")})` : ""}`,
  ];
  if (plan.skipped.length > 0) {
    lines.push("  Hoppet over:");
    for (const s of plan.skipped) lines.push(`    - ${s.ingredientId}: ${s.reason}`);
  }
  if (plan.warnings.length > 0) {
    lines.push("  ⚠ Advarsler:");
    for (const w of plan.warnings) lines.push(`    - ${w}`);
  }
  if (!dryRun && plan.recipeRemap.length > 0) {
    lines.push(
      `  Merk: berørte oppskrifter bør re-prosesseres (kanonisering → bevis → skåring) for å reflektere sammenslåingen.`,
    );
  }
  return lines.join("\n");
}

export async function handleApplyReviews(
  baseDir: string,
  options: ApplyReviewsOptions = {},
): Promise<ApplyReviewsResult> {
  await ensurePipelineDirs(baseDir);

  let decisions: IngredientReviewDecision[];
  try {
    decisions = await (options.loadDecisions ?? loadDecisionsFromSupabase)();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      message:
        `Kunne ikke hente review-beslutninger fra Supabase: ${message}\n` +
        `  Sett SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (se .env.example) og prøv igjen.`,
    };
  }

  const drafts = await listIngredientDrafts(baseDir);
  const imported = await listImportedRecipes(baseDir);
  const canonicalIds = new Set(matvaretabellenImport.ingredients.map((ingredient) => ingredient.id));

  const plan = planReviewApplication({
    draftIds: drafts.map((draft) => draft.id),
    recipes: imported.map((entry) => ({
      id: entry.recipe.id,
      ingredientIds: entry.recipe.ingredients.map((line) => line.ingredientId),
    })),
    decisions,
    canonicalIds,
  });

  if (options.dryRun) {
    return { ok: true, message: formatPlan(plan, true) };
  }

  // Anvend: pek om oppskriftslinjer (sammenslåing), så slett sammenslåtte/avviste utkast.
  const remapByRecipe = new Map(plan.recipeRemap.map((entry) => [entry.recipeId, entry.remap]));
  for (const entry of imported) {
    const remap = remapByRecipe.get(entry.recipe.id);
    if (!remap) continue;
    const updated = validateOrThrow(
      Recipe,
      {
        ...entry.recipe,
        ingredients: entry.recipe.ingredients.map((line) => ({
          ...line,
          ingredientId: remap[line.ingredientId] ?? line.ingredientId,
        })),
      },
      "Recipe",
    );
    await updateImportedRecipe(baseDir, updated);
  }
  for (const draftId of plan.removeDraftIds) {
    await deleteIngredientDraft(baseDir, draftId);
  }

  return { ok: true, message: formatPlan(plan, false) };
}
