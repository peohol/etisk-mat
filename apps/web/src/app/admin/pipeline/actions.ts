"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { loadRecipeDataGaps } from "@/data/recipe-readiness";
import { RecipeReviewDecisionType, openBlockerIssues } from "@etisk-mat/domain";
import {
  buildPublishedCorpusRepositoriesFromClient,
  createFixtureIdToUuidMapper,
  evaluateLiveProjectionGuard,
  loadLiveCatalogAllowlist,
  loadPipelineCorpus,
  projectPublishedRecipe,
} from "@etisk-mat/repository";
import {
  buildRecipeReviewDecision,
  isCandidateAwaitingReview,
  loadCandidateRecipe,
} from "@/data/recipe-review";
import { findPipelineDir } from "@/data/pipeline-admin";
import { checkRecipeDecision } from "@/data/recipe-decision-override";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadReviewIssuesForCandidate } from "@/data/review-issue";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { triggerPipelineRun } from "@/lib/pipeline-trigger";
import { getRecipeReviewRepository } from "@/lib/supabase/recipe-review";

/**
 * Felles avslutning: revalidér køen + detaljsiden og hopp tilbake til kandidaten med status-flagg.
 * `opts.anchor` scroller til riktig seksjon så tilbakemeldingen vises der handlingen skjedde.
 */
function finish(candidateId: string, status: string, opts: { anchor?: string } = {}): never {
  revalidatePath("/admin/gaps");
  revalidatePath(`/admin/pipeline/${candidateId}`);
  // Forsiden er ISR-bufret (revalidate=300); de øvrige oppskriftsflatene er force-dynamic. Tøm
  // forsidebufferen så en godkjent/forkastet oppskrift slår igjennom uten å vente på ny deploy (ADR 0082).
  revalidatePath("/");
  const anchor = opts.anchor ? `#${opts.anchor}` : "";
  redirect(`/admin/pipeline/${candidateId}?status=${status}${anchor}`);
}

/**
 * Redaktørens beslutning for én oppskriftskandidat (ADR 0082/0148/0189): «Forkast», eller en bevisst
 * overstyring av publiseringskontrollen («Overstyr og publiser likevel»). Vanlig «Godkjenn» er avviklet;
 * `checkRecipeDecision` avviser en godkjenning uten eksplisitt `overrideBlockers=1`. Overstyringen
 * føres i notatet. id-en settes server-side.
 */
export async function decideRecipe(formData: FormData): Promise<void> {
  await assertAdminAction();
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  const decision = RecipeReviewDecisionType.safeParse(String(formData.get("decision") ?? ""));
  if (!candidateId || !decision.success) finish(candidateId, "error");

  // Avvis utdaterte/manipulerte skjemaer: kandidaten må fortsatt stå til vurdering i fil-køen, ellers
  // ville vi lagret en skjult/foreldreløs beslutning et senere pipeline-steg kunne konsumere (Codex P2).
  if (!isCandidateAwaitingReview(candidateId)) finish(candidateId, "stale");

  // Åpne blokkere leses fra selve issue-artefaktet, ikke fra Supabase-resolusjonene: en lagret, men
  // ikke-anvendt resolusjon endrer ikke fila før neste kjøring (Codex P1).
  const check = checkRecipeDecision({
    decision: decision.data,
    overrideRequested: String(formData.get("overrideBlockers") ?? "") === "1",
    openBlockerCount:
      decision.data === "approved"
        ? openBlockerIssues(loadReviewIssuesForCandidate(candidateId)).length
        : 0,
  });
  if (!check.ok) finish(candidateId, check.status);

  const repo = getRecipeReviewRepository();
  if (!repo) finish(candidateId, "nostore");

  let outcome = "ok";
  try {
    const notes = String(formData.get("notes") ?? "");
    const built = buildRecipeReviewDecision(
      {
        candidateId,
        decision: decision.data,
        notes: check.marker ? (notes ? `${check.marker} ${notes}` : check.marker) : notes,
      },
      { id: randomUUID(), now: new Date().toISOString() },
    );
    await repo.upsert(built);
  } catch {
    outcome = "error";
  }
  finish(candidateId, outcome);
}

/**
 * «Send til ny kjøring» (ADR 0158/0159): admin bekrefter eksplisitt at oppskriften skal gjennom en
 * ny kjøring NÅ, og systemet varsler utførerens API-trigger (`triggerPipelineRun` – best-effort,
 * kaster aldri). Utfallet vises ærlig på siden: varslet / ikke slått på i miljøet / kom ikke fram.
 */
export async function requestPipelineRun(formData: FormData): Promise<void> {
  await assertAdminAction();
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  if (!candidateId) finish(candidateId, "run_failed", { anchor: "ny-kjoring" });
  const title = String(formData.get("recipeTitle") ?? "").trim();
  const label = title ? `«${title}» (${candidateId})` : candidateId;
  const result = await triggerPipelineRun(
    `Admin har sett på oppskriften ${label} og ber om ny kjøring: kjør «pnpm pipeline apply-review-issues» og deretter pipelinen for kandidaten.`,
  );
  const status =
    result.outcome === "sent"
      ? "run_sent"
      : result.outcome === "skipped"
        ? "run_skipped"
        : "run_failed";
  finish(candidateId, status, { anchor: "ny-kjoring" });
}

/**
 * «Gjør synlig på nettstedet» (ADR 0172): projiser ÉN ferdig publisert oppskrift til den live
 * katalogen (Supabase) med ett klikk, så en ikke-teknisk redaktør slipper den manuelle seed-workflowen.
 * Gjenbruker seed-logikken (`projectPublishedRecipe`), arver dev-seed-vaktene
 * (`evaluateLiveProjectionGuard`) og upserter KUN denne oppskriften – andre live oppskrifter er urørt.
 * Krav: oppskriften må være `published` OG stå på den committede live-katalog-allowlisten (ADR 0157),
 * ellers ville en senere avstemmende seed slettet den igjen. Utfallet vises på menneskelig norsk.
 */
export async function makeRecipeLive(formData: FormData): Promise<void> {
  await assertAdminAction();
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  // `finish` returnerer `never` (redirect), så disse tidlige utgangene narrower `recipe`/`client` under.
  if (!candidateId) finish(candidateId, "live_error", { anchor: "synlighet" });

  const recipe = loadCandidateRecipe(candidateId);
  if (!recipe) finish(candidateId, "live_error", { anchor: "synlighet" });

  // Publiseringsklar (ADR 0190): alle ingrediensene må ha data på plass (eller være avklart som «ikke
  // aktuelt») før oppskriften vises. Siden skjuler knappen da, men handlingen sjekker selv også.
  if ((await loadRecipeDataGaps(candidateId)).length > 0) {
    finish(candidateId, "live_waiting_data", { anchor: "synlighet" });
  }

  const guard = evaluateLiveProjectionGuard({
    SUPABASE_URL: process.env.SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    ALLOW_LIVE_PROJECTION: process.env.ALLOW_LIVE_PROJECTION,
    DISABLE_LIVE_PROJECTION: process.env.DISABLE_LIVE_PROJECTION,
  });
  if (guard.mode !== "write") {
    // Logg HVORFOR det ble blokkert (host + generiske grunner, aldri nøkkelen) for diagnostikk.
    console.warn(
      `makeRecipeLive blokkert (mål: ${guard.targetHost ?? "ukjent"}): ${guard.reasons.join("; ")}`,
    );
    finish(candidateId, "live_disabled", { anchor: "synlighet" });
  }

  const client = createSupabaseAdminClient();
  if (!client) finish(candidateId, "live_nostore", { anchor: "synlighet" });

  let status = "live_error";
  let slug: string | undefined;
  try {
    const pipelineDir = findPipelineDir();
    const result = await projectPublishedRecipe(
      buildPublishedCorpusRepositoriesFromClient(client),
      {
        recipeId: recipe.id,
        mapId: createFixtureIdToUuidMapper(),
        raw: loadPipelineCorpus(pipelineDir),
        allowlist: loadLiveCatalogAllowlist(pipelineDir),
      },
    );
    if (result.status === "not_allowlisted") {
      status = "live_not_allowlisted";
    } else if (result.status === "not_published" || result.status === "not_found") {
      status = "live_not_published";
    } else if (result.wrote) {
      status = "live_ok";
      slug = recipe.slug;
    } else {
      // `ready` men ikke skrevet = en DETERMINISTISK datafeil (invariant/FK), ikke en forbigående
      // feil. Skill den fra `live_error` («prøv igjen») så admin ikke klikker i evig sirkel, og logg
      // hva som feilet for teknisk oppfølging.
      console.warn(
        `makeRecipeLive: kunne ikke gjøre "${recipe.id}" synlig (datafeil): ${result.errors.join("; ")}`,
      );
      status = "live_blocked_data";
    }
  } catch (error) {
    console.error("makeRecipeLive: uventet feil ved projisering:", error);
    status = "live_error";
  }

  if (status === "live_ok") {
    // Tøm bufrene så oppskriften slår igjennom i katalogen umiddelbart (forsiden er ISR-bufret).
    revalidatePath("/oppskrifter");
    revalidatePath("/sok");
    if (slug) revalidatePath(`/oppskrifter/${slug}`);
  }
  finish(candidateId, status, { anchor: "synlighet" });
}

/** Angre en beslutning: legg kandidaten tilbake i køen (sletter Supabase-raden for kandidaten). */
export async function undoRecipeDecision(formData: FormData): Promise<void> {
  await assertAdminAction();
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  const repo = getRecipeReviewRepository();
  if (!candidateId || !repo) finish(candidateId, "error");

  let outcome = "undone";
  try {
    await repo.deleteByCandidate(candidateId);
  } catch {
    outcome = "error";
  }
  finish(candidateId, outcome);
}
