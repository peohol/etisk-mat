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
  loadWorkRecipe,
  saveWorkRecipe,
  updateImportedRecipe,
} from "./fileStores";

/**
 * CLI-laget for å REALISERE admins ingrediens-review-beslutninger på fil-korpuset (ADR 0067).
 *
 * Henter beslutningene fra Supabase («fasit»), leser ingrediens-/oppskriftsutkastene fra fil-køen
 * («innboks»), planlegger deterministisk (planReviewApplication), og anvender: peker oppskriftslinjer
 * om ved sammenslåing (både utkastet og arbeidskopien) og sletter sammenslåtte/avviste utkast. `--dry-run` viser planen uten å skrive.
 */

export interface ApplyReviewsResult {
  ok: boolean;
  message: string;
}

/** Minimal port mot review-beslutningene: liste + KONSUMER (slett) en anvendt beslutning. */
export interface ReviewDecisionsPort {
  list(): Promise<IngredientReviewDecision[]>;
  deleteByIngredient(ingredientId: string): Promise<boolean>;
}

export interface ApplyReviewsOptions {
  /** Vis planen uten å endre noe. */
  dryRun?: boolean;
  /** Overstyrbar beslutningskilde (test). Default: Supabase via service-role. */
  decisions?: ReviewDecisionsPort;
}

/** Default-port: SupabaseIngredientReviewDecisionRepository (kobles til lat, kun ved bruk). */
function supabaseDecisionsPort(): ReviewDecisionsPort {
  let repo: SupabaseIngredientReviewDecisionRepository | undefined;
  const get = (): SupabaseIngredientReviewDecisionRepository =>
    (repo ??= SupabaseIngredientReviewDecisionRepository.fromSupabaseClient(
      createSupabaseServerClient(),
    ));
  return {
    list: () => get().list(),
    deleteByIngredient: (id) => get().deleteByIngredient(id),
  };
}

/** Oppskriften med linjene pekt om til ingrediensene utkastene ble slått sammen med. */
function remapIngredients(recipe: Recipe, remap: Readonly<Record<string, string>>): Recipe {
  return validateOrThrow(
    Recipe,
    {
      ...recipe,
      ingredients: recipe.ingredients.map((line) => ({
        ...line,
        ingredientId: remap[line.ingredientId] ?? line.ingredientId,
      })),
    },
    "Recipe",
  );
}

function formatPlan(plan: ReviewApplicationPlan, dryRun: boolean, consumed = 0): string {
  const lines = [
    dryRun ? "TØRRKJØRING – ingenting er endret:" : "Review-beslutninger anvendt:",
    `  Godkjent som ny: ${plan.approvedIds.length}`,
    `  Slått sammen: ${plan.merges.length}${plan.merges.length ? ` (${plan.merges.map((m) => `${m.draftId}→${m.targetId}`).join(", ")})` : ""}`,
    `  Avvist: ${plan.rejectedIds.length}${plan.rejectedIds.length ? ` (${plan.rejectedIds.join(", ")})` : ""}`,
    `  Utkast fjernet: ${plan.removeDraftIds.length}`,
    `  Oppskrifter pekt om: ${plan.recipeRemap.length}${plan.recipeRemap.length ? ` (${plan.recipeRemap.map((r) => r.recipeId).join(", ")})` : ""}`,
    ...(dryRun ? [] : [`  Beslutninger konsumert: ${consumed}`]),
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

  const port = options.decisions ?? supabaseDecisionsPort();
  let decisions: IngredientReviewDecision[];
  try {
    decisions = await port.list();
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
  const canonicalIds = new Set(
    matvaretabellenImport.ingredients.map((ingredient) => ingredient.id),
  );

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
    // Stegene leser arbeidskopien, så den må pekes om også. Den pekes om for seg (ikke overskrives med
    // utkastet): den kan ha en utfylt vekt som bare ligger der (fill-in, ADR 0095). Den skrives først,
    // fordi planen lages av utkastet: ved et avbrudd mellom de to gjør neste kjøring begge på nytt.
    const work = entry.candidateId ? await loadWorkRecipe(baseDir, entry.candidateId) : undefined;
    if (work) await saveWorkRecipe(baseDir, entry.candidateId, remapIngredients(work, remap));
    await updateImportedRecipe(baseDir, remapIngredients(entry.recipe, remap));
  }

  // Slett utkastene som er slått sammen eller avvist. En sammenslåing beholdes i databasen: raden der
  // ville ellers stått uten beslutning og kommet i køen på nytt, og samme navn skal gi samme svar neste
  // gang. En avvisning KONSUMERES: den peker ikke på noen erstatning, så et senere utkast med samme id
  // må vurderes på nytt i stedet for å slettes stille (Codex P2, PR #161).
  const rejected = new Set(plan.rejectedIds);
  let consumed = 0;
  for (const draftId of plan.removeDraftIds) {
    if (rejected.has(draftId) && (await port.deleteByIngredient(draftId))) consumed += 1;
    await deleteIngredientDraft(baseDir, draftId);
  }

  return { ok: true, message: formatPlan(plan, false, consumed) };
}
