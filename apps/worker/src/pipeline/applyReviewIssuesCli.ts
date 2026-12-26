import { randomUUID } from "node:crypto";
import {
  acceptsReviewDecision,
  agentInstructionsFromResolutions,
  buildBorrowedNutritionEvidence,
  buildRecipeSubmission,
  isRequeueDrivenAction,
  planReviewResolutions,
  isBeforeRecipeImport,
  resolutionAppliesToIssue,
  type NewRecipeSubmissionInput,
  type ReviewIssue,
  type ReviewResolution,
} from "@etisk-mat/domain";
import {
  SupabaseRecipeSubmissionRepository,
  SupabaseReviewResolutionRepository,
  createSupabaseServerClient,
} from "@etisk-mat/repository";
import { returnToScoring } from "./orderedRerunsCli";
import {
  createFilePipelineStores,
  ensurePipelineDirs,
  listCandidates,
  listImportedRecipes,
  loadCandidate,
  loadReviewIssues,
  saveAdminEvidence,
  saveAdminInstructions,
  saveReviewIssues,
  saveWorkRecipe,
  updateImportedRecipe,
} from "./fileStores";

/**
 * CLI-laget som REALISERER admins review-RESOLUSJONER på fil-køen (ADR 0102/0103, Fase 3).
 *
 * «Supabase som fasit, filer som innboks»: pipelinen skrev `ReviewIssue`-er som fil-artefakter; admin
 * avga `ReviewResolution`-er (Supabase, eller en lokal JSON-fil for det Supabase-frie håndtrykket, ADR
 * 0097). Her hentes resolusjonene, kobles til sine issues per kandidat, og effektueres DETERMINISTISK
 * via `planReviewResolutions`: den korrigerte oppskriften skrives tilbake, og issuene markeres
 * `resolved`/`dismissed`.
 *
 * Idempotent: en resolusjon på et issue som ikke er åpent ignoreres av planleggeren, så re-kjøring er
 * trygt. Resolusjonene SLETTES ikke (varig revisjonsspor). Publisering skjer fortsatt via
 * `apply-recipe-reviews` (admin godkjenner den korrigerte retten); dette steget RETTER bare dataene.
 */

export interface ApplyReviewIssuesResult {
  ok: boolean;
  message: string;
}

/** Minimal port mot resolusjonene: bare liste (resolusjonene beholdes som revisjonsspor). */
export interface ReviewResolutionsPort {
  list(): Promise<ReviewResolution[]>;
}

/** Minimal port mot oppskrifts-innboksen: opprett en innsending (`incorporate_subrecipe`, Fase 1). */
export interface RecipeSubmissionsPort {
  create(submission: unknown): Promise<unknown>;
}

export interface ApplyReviewIssuesOptions {
  /** Vis planen uten å skrive. */
  dryRun?: boolean;
  /** Overstyrbar resolusjonskilde (lokal/test). Default: Supabase via service-role. */
  resolutions?: ReviewResolutionsPort;
  /** Overstyrbar innboks-port for underoppskrifter (lokal/test). Default: Supabase via service-role. */
  submissions?: RecipeSubmissionsPort;
  /** Klokke (test). Default: systemtid. */
  now?: () => Date;
  /** Id-generator (test) – brukes ved requeue-re-inntak (provenance) + underoppskrift-id. Default: UUID. */
  createId?: () => string;
}

/** Statisk resolusjonskilde (lokal/test) – ingen Supabase. */
export function staticResolutionsPort(
  resolutions: readonly ReviewResolution[],
): ReviewResolutionsPort {
  return { list: async () => [...resolutions] };
}

/** Default-port: SupabaseReviewResolutionRepository (kobles til lat, kun ved bruk). */
export function supabaseResolutionsPort(): ReviewResolutionsPort {
  let repo: SupabaseReviewResolutionRepository | undefined;
  const get = (): SupabaseReviewResolutionRepository =>
    (repo ??= SupabaseReviewResolutionRepository.fromSupabaseClient(createSupabaseServerClient()));
  return { list: () => get().list() };
}

/** Bygger en validert `RecipeSubmission` (status `inbox`) fra apply-planens underoppskrift-input. */
function buildSubRecipeSubmission(
  input: NewRecipeSubmissionInput,
  id: string,
  nowIso: string,
): unknown {
  return buildRecipeSubmission(input, { id, now: nowIso });
}

/** Statisk innboks-port (lokal/test) – samler innsendingene i en array. */
export function collectingSubmissionsPort(sink: unknown[]): RecipeSubmissionsPort {
  return {
    create: async (submission) => {
      sink.push(submission);
      return submission;
    },
  };
}

/** Default-port: SupabaseRecipeSubmissionRepository (kobles til lat, kun ved bruk). */
function supabaseSubmissionsPort(): RecipeSubmissionsPort {
  let repo: SupabaseRecipeSubmissionRepository | undefined;
  const get = (): SupabaseRecipeSubmissionRepository =>
    (repo ??= SupabaseRecipeSubmissionRepository.fromSupabaseClient(createSupabaseServerClient()));
  return { create: (submission) => get().create(submission) };
}

export async function handleApplyReviewIssues(
  baseDir: string,
  options: ApplyReviewIssuesOptions = {},
): Promise<ApplyReviewIssuesResult> {
  await ensurePipelineDirs(baseDir);

  const port = options.resolutions ?? supabaseResolutionsPort();
  let resolutions: ReviewResolution[];
  try {
    resolutions = await port.list();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      message:
        `Kunne ikke hente review-resolusjoner fra Supabase: ${message}\n` +
        `  Sett SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (se .env.example), eller bruk ` +
        `--resolutions-file <sti> for et lokalt håndtrykk.`,
    };
  }
  if (resolutions.length === 0) {
    return { ok: true, message: "Ingen review-resolusjoner å anvende." };
  }

  // Bygg issue→kandidat-indeks fra fil-issuene (resolusjoner peker på issueId, ikke kandidat).
  const candidates = await listCandidates(baseDir);
  const issuesByCandidate = new Map<string, ReviewIssue[]>();
  const candidateByIssueId = new Map<string, string>();
  for (const candidate of candidates) {
    // Leses oppskriften på nytt fra kilden, hører problemene til versjonen som skal erstattes.
    if (isBeforeRecipeImport(candidate.status)) continue;
    const issues = await loadReviewIssues(baseDir, candidate.id);
    if (issues.length === 0) continue;
    issuesByCandidate.set(candidate.id, issues);
    for (const issue of issues) candidateByIssueId.set(issue.id, candidate.id);
  }
  // Kandidatstatus er allerede lest av `listCandidates` – indekser den så vi kan avgjøre om requeue-
  // drevne beslutninger faktisk lar seg effektuere FØR planleggeren kjøres (ADR 0170).
  const candidateById = new Map(candidates.map((candidate) => [candidate.id, candidate]));

  const importedByCandidate = new Map(
    (await listImportedRecipes(baseDir)).map((entry) => [entry.candidateId, entry]),
  );

  const resolutionsByCandidate = new Map<string, ReviewResolution[]>();
  const orphanIssueIds: string[] = [];
  for (const resolution of resolutions) {
    const candidateId = candidateByIssueId.get(resolution.issueId);
    if (candidateId === undefined) {
      orphanIssueIds.push(resolution.issueId);
      continue;
    }
    const list = resolutionsByCandidate.get(candidateId) ?? [];
    list.push(resolution);
    resolutionsByCandidate.set(candidateId, list);
  }

  const dryRun = options.dryRun ?? false;
  const now = options.now ?? (() => new Date());
  const createId = options.createId ?? (() => randomUUID());
  const submissionsPort = options.submissions ?? supabaseSubmissionsPort();
  // Stores trengs til `borrow_data` (kilde-næringsoppslag) og requeue-re-inntak. Opprett én gang.
  const stores = createFilePipelineStores(baseDir, {
    now: options.now,
    createId: options.createId,
  });
  let appliedCount = 0;
  let skippedCount = 0;
  const requeueCandidates: string[] = [];
  const lines: string[] = [
    dryRun ? "TØRRKJØRING – ingenting er endret:" : "Review-resolusjoner anvendt:",
  ];

  for (const [candidateId, candidateResolutions] of resolutionsByCandidate) {
    const issues = issuesByCandidate.get(candidateId) ?? [];
    const entry = importedByCandidate.get(candidateId);
    if (entry === undefined) {
      lines.push(`  - ${candidateId}: hoppet over (fant ikke oppskriftsutkastet).`);
      skippedCount += candidateResolutions.length;
      continue;
    }

    // Requeue-drevne beslutninger kan bare effektueres hvis kandidaten faktisk kan re-inntas for
    // re-skåring (`acceptsReviewDecision`). Er den ikke det (f.eks. publisert), fail-closer
    // planleggeren dem (ADR 0170) så datahullet ikke stille forsvinner fra admin-køen (Codex PR #500).
    const candidate = candidateById.get(candidateId);
    const decidedIds = new Set(candidateResolutions.map((resolution) => resolution.issueId));
    const canRequeue = issues.some(
      (issue) =>
        issue.status === "open" &&
        decidedIds.has(issue.id) &&
        acceptsReviewDecision(candidate?.status, issue),
    );
    const plan = planReviewResolutions(
      entry.recipe,
      issues,
      candidateResolutions,
      now().toISOString(),
      { canRequeue },
    );
    const applied = plan.outcomes.filter((outcome) => outcome.applied).length;
    const skipped = plan.outcomes.filter((outcome) => !outcome.applied);
    appliedCount += applied;
    skippedCount += skipped.length;
    // En kandidat til vurdering kjøres alltid gjennom gaten på nytt når en beslutning er tatt i bruk,
    // også ved `dismiss`/`remove`/`edit_steps` som ikke selv krever re-skåring. Ellers ville en
    // oppskrift som bare holdes igjen av advarsler, blitt stående i needs_review etter at alle
    // advarslene er avvist (ADR 0193, Codex PR #591).
    if (plan.requeue || (canRequeue && plan.outcomes.some((outcome) => outcome.applied))) {
      requeueCandidates.push(candidateId);
    }

    const resolved = new Set(plan.resolvedIssueIds);
    const dismissed = new Set(plan.dismissedIssueIds);
    const updatedIssues: ReviewIssue[] = issues.map((issue) => {
      if (resolved.has(issue.id)) return { ...issue, status: "resolved" };
      if (dismissed.has(issue.id)) return { ...issue, status: "dismissed" };
      return issue;
    });
    const remainingBlockers = updatedIssues.filter(
      (issue) => issue.status === "open" && issue.severity === "blocker",
    ).length;

    const recipeUpdated = plan.recipe !== entry.recipe;
    const evidenceCount = plan.evidenceToWrite.length;
    const submissionCount = plan.subRecipeSubmissions.length;
    const borrowCount = plan.borrowNutritionRequests.length;
    lines.push(
      `  - ${candidateId}: ${applied} anvendt, ${skipped.length} hoppet over` +
        `${recipeUpdated ? ", oppskrift oppdatert" : ""}` +
        `${evidenceCount > 0 ? `, ${evidenceCount} bevis lagt inn` : ""}` +
        `${submissionCount > 0 ? `, ${submissionCount} underoppskrift(er) i innboks` : ""}` +
        `${borrowCount > 0 ? `, ${borrowCount} næringslån` : ""}` +
        `, ${remainingBlockers} blocker(e) gjenstår.`,
    );
    for (const outcome of skipped) {
      lines.push(
        `      ⚠ ${outcome.issueId} (${outcome.action}): ${outcome.reason ?? "ukjent grunn"}`,
      );
    }
    // Fail-closed-oppsummering (ADR 0170): når kandidaten ikke er re-inntakbar, holdes requeue-drevne
    // beslutninger igjen. Rapportér det tydelig og pek på riktig vei for en publisert rett, slik at
    // hullet ikke bare stille forsvinner (Codex PR #500).
    if (!canRequeue) {
      const heldBack = skipped.filter((outcome) => isRequeueDrivenAction(outcome.action));
      if (heldBack.length > 0) {
        lines.push(
          `      ⓘ ${heldBack.length} requeue-drevet beslutning holdt igjen (fail-closed): «${candidateId}» er ` +
            `${candidate?.status ?? "ukjent status"} og kan ikke re-inntas for re-skåring, så datahullet vises ` +
            `fortsatt i admin-køen. Rett vei for en publisert rett: kjør «reassess» (dyrevelferd: kjør velferds-` +
            `kildesporet «agent welfare-source» + «reassess») – ikke requeue.`,
        );
      }
    }
    // Ikke-blokkerende advarsler (f.eks. ADR 0101-kryssjekk fant ikke tallet i kildeutdraget): beviset er
    // lagt inn, men løftes for admin.
    for (const outcome of plan.outcomes) {
      if (outcome.applied && outcome.warning !== undefined) {
        lines.push(`      ⚠ ${outcome.issueId} (${outcome.action}): ${outcome.warning}`);
      }
    }

    // Admin-beskjeder til neste kjøring (ADR 0160): resolusjonenes `notes` materialiseres som
    // instructions-artefakt, som KI-stegene (utstyr/veiledede steg + skeptiker) fletter inn i
    // promptene. Skrives ALLTID for kandidater med resolusjoner (også tom liste – da SLETTES et
    // ev. utdatert artefakt), så beskjedene alltid speiler gjeldende resolusjoner.
    const issueById = new Map(issues.map((issue) => [issue.id, issue]));
    const instructions = agentInstructionsFromResolutions(
      candidateResolutions.filter((resolution) => {
        const issue = issueById.get(resolution.issueId);
        return issue === undefined || resolutionAppliesToIssue(resolution, issue);
      }),
      issues,
    );
    if (instructions.length > 0) {
      lines.push(`      ${instructions.length} beskjed(er) til agentene ved neste kjøring.`);
    }

    if (!dryRun) {
      await saveAdminInstructions(baseDir, candidateId, instructions);
      if (recipeUpdated) {
        await updateImportedRecipe(baseDir, plan.recipe);
        // Hold arbeidskopien (work/<id>/recipe.json) i takt med utkastet: en requeue re-skårer
        // arbeidskopien, så uten dette ville set_quantity/choose_match/link_subrecipe blitt re-skåret
        // mot den UTDATERTE oppskriften. Kritisk for mal-uten-mengder-ruten (ADR 0163/0164), der
        // set_quantity er nettopp det som skal gi retten mengder å skåre på.
        await saveWorkRecipe(baseDir, candidateId, plan.recipe);
      }
      if (evidenceCount > 0) await saveAdminEvidence(baseDir, plan.evidenceToWrite);
      // Underoppskrifter (incorporate_subrecipe): id/tidsstempel settes her, deretter inn i innboksen.
      for (const input of plan.subRecipeSubmissions) {
        const submission = buildSubRecipeSubmission(input, createId(), now().toISOString());
        await submissionsPort.create(submission);
      }
      // Næringslån (borrow_data): slå opp kilde-ingrediensens næring, bygg lånte (lavere-confidence)
      // bevis for mål-ingrediensen, og persistér som admin-bevis. Kilde uten skårbar næring ⇒ advarsel.
      for (const request of plan.borrowNutritionRequests) {
        const sourceNutrition = await stores.evidence.nutritionFor(request.sourceIngredientId);
        const borrowed = buildBorrowedNutritionEvidence(sourceNutrition, {
          targetIngredientId: request.targetIngredientId,
          sourceIngredientId: request.sourceIngredientId,
          now: now().toISOString(),
        });
        if (borrowed.length > 0) await saveAdminEvidence(baseDir, borrowed);
        else
          lines.push(
            `      ⚠ næringslån: «${request.sourceIngredientId}» har ingen skårbar næring å låne til «${request.targetIngredientId}».`,
          );
      }
      if (resolved.size > 0 || dismissed.size > 0) {
        await saveReviewIssues(baseDir, candidateId, updatedIssues);
      }
    }
  }

  if (orphanIssueIds.length > 0) {
    const unique = [...new Set(orphanIssueIds)];
    lines.push(`  Ukjente issues (ingen åpen kandidat): ${unique.length} (${unique.join(", ")}).`);
  }
  if (requeueCandidates.length > 0) {
    if (dryRun) {
      lines.push(
        `  Ville re-inntatt (requeue): ${requeueCandidates.join(", ")} (→ evidence_gathered).`,
      );
    } else {
      // Requeue = admin korrigerte issuene og ber om ny kjøring. RE-INNTA den korrigerte kandidaten
      // needs_review → evidence_gathered (speiler oppdateringsagenten, ADR 0068), og slett utdaterte
      // KI-svar (forklaring/utstyr/skeptiker) så re-kjøringen krever friske svar mot det korrigerte
      // grunnlaget. Deretter kjøres skåring → forklaring → utstyr → review på nytt.
      const reintaken: string[] = [];
      for (const candidateId of requeueCandidates) {
        const candidate = await loadCandidate(baseDir, candidateId);
        await returnToScoring(baseDir, candidate, stores);
        reintaken.push(candidateId);
      }
      if (reintaken.length > 0) {
        lines.push(
          `  Re-inntatt for ny kjøring (requeue): ${reintaken.join(", ")} (→ evidence_gathered). ` +
            "Neste: kjør skåring → forklaring → utstyr → review på nytt.",
        );
      }
    }
  }
  lines.push(`  Sum: ${appliedCount} anvendt, ${skippedCount} hoppet over.`);
  if (!dryRun && appliedCount > 0) {
    lines.push(
      "  Merk: godkjenn den korrigerte retten med «apply-recipe-reviews». Web leser oppskrifter live " +
        "fra DB (ADR 0141–0143); kjør «pnpm --filter @etisk-mat/web sync:reference» etter publisering og " +
        "commit hvis fila endret seg (regenererer ingrediens-katalogens id-indeks + referansedata).",
    );
  }
  return { ok: true, message: lines.join("\n") };
}
