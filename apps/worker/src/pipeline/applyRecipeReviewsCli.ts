import { randomUUID } from "node:crypto";
import {
  Recipe,
  RecipeReviewDecision,
  RejectedCandidate,
  type RecipeCandidate,
} from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import {
  SupabaseRecipeReviewDecisionRepository,
  createSupabaseServerClient,
} from "@etisk-mat/repository";
import {
  planRecipeReviewApplication,
  type RecipeReviewApplicationPlan,
} from "./applyRecipeReviews";
import { supabaseResolutionsPort, type ReviewResolutionsPort } from "./applyReviewIssuesCli";
import { advanceCandidate } from "./steps";
import {
  appendToLiveCatalogAllowlist,
  createFilePipelineStores,
  ensurePipelineDirs,
  listCandidates,
  listImportedRecipes,
  loadReviewIssues,
  loadScores,
  updateImportedRecipe,
} from "./fileStores";

/**
 * CLI-laget for å REALISERE admins OPPSKRIFTS-review-beslutninger på fil-køen (ADR 0082).
 *
 * Henter beslutningene fra Supabase («fasit») – ELLER lokalt via CLI-flagg (`--approve`/`--reject`,
 * ADR 0097) når Supabase-nøkler bevisst holdes ute av kjøremiljøet – leser kandidatene/oppskriftene
 * fra fil-køen («innboks»), planlegger deterministisk (planRecipeReviewApplication), og anvender:
 *   - approved → needs_review → reviewed → published, oppskriften får status `published` + skårene påført.
 *   - rejected → needs_review → rejected, arkivert som RejectedCandidate (manual).
 *
 * `--dry-run` viser planen uten å skrive. Web leser publiserte oppskrifter live fra Supabase
 * (ADR 0141–0143); den publiserte oppskriften vises i appen når den finnes i DB (seedes via det
 * publiserte korpuset, ADR 0133). Intet oppskrifts-bundle lenger.
 *
 * Beslutningene SLETTES bevisst IKKE: kandidat-id-ene er tilfeldige UUID-er (ingen gjenbruk slik som
 * ingrediensenes deterministiske `ing-<slug>`), så statussjekken alene gjør jobben idempotent, og raden
 * blir et varig revisjonsspor av admins verdikt.
 *
 * Publiserings-guard (ADR 0161): runbooken kjører `apply-review-issues` FØR dette steget, men som
 * belte-og-bukser nektes godkjenning av en kandidat som har lagrede resolusjoner for issues som
 * fortsatt står `open` i fil-køen (beslutninger som ennå ikke er lagt inn i oppskriften). Gjelder
 * også `--approve`-overstyringen.
 */

export interface ApplyRecipeReviewsResult {
  ok: boolean;
  message: string;
}

/** Minimal port mot oppskrifts-review-beslutningene: bare liste (beslutningene beholdes). */
export interface RecipeReviewDecisionsPort {
  list(): Promise<RecipeReviewDecision[]>;
}

export interface ApplyRecipeReviewsOptions {
  /** Vis planen uten å endre noe. */
  dryRun?: boolean;
  /** Overstyrbar beslutningskilde (test). Default: Supabase via service-role. */
  decisions?: RecipeReviewDecisionsPort;
  /**
   * Kilde for admins per-problem-resolusjoner, brukt av publiserings-guarden (ADR 0161).
   * Default: Supabase via service-role. Lokalt håndtrykk (ADR 0097): `--resolutions-file`.
   */
  resolutions?: ReviewResolutionsPort;
  /** Klokke (test). Default: systemtid. */
  now?: () => Date;
}

/**
 * Bygger validerte review-beslutninger LOKALT (Supabase-fritt fil-håndtrykk, ADR 0097).
 *
 * Repo-eier (admin) avgir godkjenn/forkast direkte på CLI-en når Supabase-nøkler ikke skal ligge i
 * kjøremiljøet. Beslutningen er den samme `RecipeReviewDecision` som Supabase-porten ville levert –
 * bare oppgitt lokalt. Samme prinsipp som resten av pipelinen, som kjører uten eksterne nøkler.
 */
export interface LocalRecipeReviewDecisionInput {
  approve?: readonly string[];
  reject?: readonly string[];
  reviewedBy?: string;
  notes?: string;
  now?: () => Date;
  createId?: () => string;
}

export function buildLocalRecipeReviewDecisions(
  input: LocalRecipeReviewDecisionInput,
): RecipeReviewDecision[] {
  const now = input.now ?? (() => new Date());
  const createId = input.createId ?? (() => randomUUID());
  const ts = now().toISOString();
  const make = (candidateId: string, decision: "approved" | "rejected"): RecipeReviewDecision =>
    validateOrThrow(
      RecipeReviewDecision,
      {
        id: createId(),
        candidateId,
        decision,
        reviewedBy: input.reviewedBy ?? "lokal-admin (CLI)",
        ...(input.notes ? { notes: input.notes } : {}),
        createdAt: ts,
        updatedAt: ts,
      },
      "RecipeReviewDecision",
    );
  return [
    ...(input.approve ?? []).map((id) => make(id, "approved")),
    ...(input.reject ?? []).map((id) => make(id, "rejected")),
  ];
}

/** Statisk beslutningskilde (lokal/test) – ingen Supabase. */
export function staticDecisionsPort(
  decisions: readonly RecipeReviewDecision[],
): RecipeReviewDecisionsPort {
  return { list: async () => [...decisions] };
}

/** Default-port: SupabaseRecipeReviewDecisionRepository (kobles til lat, kun ved bruk). */
function supabaseDecisionsPort(): RecipeReviewDecisionsPort {
  let repo: SupabaseRecipeReviewDecisionRepository | undefined;
  const get = (): SupabaseRecipeReviewDecisionRepository =>
    (repo ??= SupabaseRecipeReviewDecisionRepository.fromSupabaseClient(
      createSupabaseServerClient(),
    ));
  return { list: () => get().list() };
}

function formatPlan(plan: RecipeReviewApplicationPlan, dryRun: boolean): string {
  const lines = [
    dryRun ? "TØRRKJØRING – ingenting er endret:" : "Oppskrifts-review-beslutninger anvendt:",
    `  Publisert: ${plan.publish.length}${plan.publish.length ? ` (${plan.publish.map((p) => p.recipeId).join(", ")})` : ""}`,
    `  Forkastet: ${plan.reject.length}${plan.reject.length ? ` (${plan.reject.map((r) => r.candidateId).join(", ")})` : ""}`,
  ];
  if (plan.skipped.length > 0) {
    lines.push("  Hoppet over:");
    for (const s of plan.skipped) lines.push(`    - ${s.candidateId}: ${s.reason}`);
  }
  if (plan.warnings.length > 0) {
    lines.push("  ⚠ Advarsler:");
    for (const w of plan.warnings) lines.push(`    - ${w}`);
  }
  if (!dryRun && plan.publish.length > 0) {
    lines.push(
      "  Merk: web leser oppskrifter live fra Supabase (ADR 0141–0143); oppskriften vises når den finnes i DB (seedes via det publiserte korpuset, ADR 0133).",
    );
  }
  return lines.join("\n");
}

export async function handleApplyRecipeReviews(
  baseDir: string,
  options: ApplyRecipeReviewsOptions = {},
): Promise<ApplyRecipeReviewsResult> {
  await ensurePipelineDirs(baseDir);

  const port = options.decisions ?? supabaseDecisionsPort();
  let decisions: RecipeReviewDecision[];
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

  const candidates = await listCandidates(baseDir);
  const candidateById = new Map<string, RecipeCandidate>(candidates.map((c) => [c.id, c]));

  // Publiserings-guard (ADR 0161, belte-og-bukser til runbookens steg 5 → 6): finn issues som
  // fortsatt står `open` i fil-køen, men har en lagret resolusjon – dvs. admin-beslutninger som
  // `apply-review-issues` ennå ikke har lagt inn i oppskriften. Godkjenning av slike kandidater
  // nektes av planleggeren, ellers publiseres utdatert oppskrifts-JSON.
  const unappliedResolutionIssueIds = new Map<string, string[]>();
  let guardWarning: string | undefined;
  if (decisions.length > 0) {
    try {
      const resolutions = await (options.resolutions ?? supabaseResolutionsPort()).list();
      if (resolutions.length > 0) {
        const candidateByOpenIssueId = new Map<string, string>();
        for (const candidate of candidates) {
          for (const issue of await loadReviewIssues(baseDir, candidate.id)) {
            if (issue.status === "open") candidateByOpenIssueId.set(issue.id, candidate.id);
          }
        }
        for (const resolution of resolutions) {
          const candidateId = candidateByOpenIssueId.get(resolution.issueId);
          if (candidateId === undefined) continue;
          const ids = unappliedResolutionIssueIds.get(candidateId) ?? [];
          if (!ids.includes(resolution.issueId)) ids.push(resolution.issueId);
          unappliedResolutionIssueIds.set(candidateId, ids);
        }
      }
    } catch (error) {
      // Uten Supabase (det lokale håndtrykket, ADR 0097) kan guarden ikke sjekke noe – degradér med
      // en tydelig advarsel i stedet for å blokkere hele det Supabase-frie løpet.
      guardWarning =
        `Publiserings-guarden fikk ikke sjekket lagrede review-beslutninger ` +
        `(${error instanceof Error ? error.message : String(error)}). ` +
        `Har admin lagret beslutninger på problemer, kjør «pnpm pipeline apply-review-issues» FØR publisering.`;
    }
  }

  const plan = planRecipeReviewApplication({
    candidates: candidates.map((c) => ({
      id: c.id,
      status: c.status,
      ...(c.recipeId ? { recipeId: c.recipeId } : {}),
    })),
    decisions,
    unappliedResolutionIssueIds,
  });
  if (guardWarning !== undefined) plan.warnings.push(guardWarning);

  if (options.dryRun) {
    return { ok: true, message: formatPlan(plan, true) };
  }

  const now = options.now ?? (() => new Date());
  const stores = createFilePipelineStores(baseDir, { now });
  const recipeById = new Map(
    (await listImportedRecipes(baseDir)).map((entry) => [entry.recipe.id, entry.recipe]),
  );

  // Publiser: needs_review → reviewed → published, påfør skårene og sett status `published`.
  for (const { candidateId, recipeId } of plan.publish) {
    const candidate = candidateById.get(candidateId);
    const recipe = recipeById.get(recipeId);
    if (!candidate || !recipe) continue;

    let scores;
    try {
      scores = await loadScores(baseDir, candidateId);
    } catch (error) {
      plan.warnings.push(
        `Publisering av ${candidateId} hoppet over: ${error instanceof Error ? error.message : String(error)}`,
      );
      continue;
    }

    const publishedRecipe = validateOrThrow(
      Recipe,
      { ...recipe, scores: [...scores], status: "published", updatedAt: now().toISOString() },
      "Recipe",
    );
    // Skriv oppskriftsfila FØR kandidaten avanseres: feiler skrivingen, står kandidaten fortsatt på
    // needs_review og en ny kjøring prøver på nytt. Motsatt rekkefølge ville etterlatt en publisert
    // kandidat med et upublisert oppskriftsutkast (planleggeren ville da hoppet over den for alltid).
    await updateImportedRecipe(baseDir, publishedRecipe);
    // ADR 0157: godkjenn oppskriften for den offentlige live-katalogen (seed projiserer kun disse).
    await appendToLiveCatalogAllowlist(baseDir, publishedRecipe.id);
    const reviewed = await advanceCandidate(candidate, "reviewed", {}, stores);
    await advanceCandidate(reviewed, "published", {}, stores);
  }

  // Forkast: needs_review → rejected, arkivert (manual) slik at kilden ikke vurderes på nytt.
  for (const { candidateId, notes } of plan.reject) {
    const candidate = candidateById.get(candidateId);
    if (!candidate) continue;
    await advanceCandidate(candidate, "rejected", {}, stores);
    const rejected = validateOrThrow(
      RejectedCandidate,
      {
        id: randomUUID(),
        candidateId: candidate.id,
        fingerprint: candidate.fingerprint,
        sourceUrl: candidate.sourceUrl,
        reason: "manual",
        ...(notes ? { notes } : {}),
        rejectedAt: now().toISOString(),
      },
      "RejectedCandidate",
    );
    await stores.rejected.save(rejected);
  }

  return { ok: true, message: formatPlan(plan, false) };
}
