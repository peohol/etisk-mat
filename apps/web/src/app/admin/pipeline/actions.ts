"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { loadRecipeDataGaps } from "@/data/recipe-readiness";
import {
  EvidenceValueBasis,
  EvidenceValueUnit,
  RecipeReviewDecisionType,
  ReviewResolutionAction,
  allowedBasesForValueUnit,
  isRequeueDrivenAction,
  lostSourceQuantities,
  openBlockerIssues,
  type ReviewResolution,
  type ReviewResolutionAction as ReviewResolutionActionType,
  type ReviewResolutionSnapshot,
} from "@etisk-mat/domain";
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
import {
  buildReviewResolution,
  loadReviewIssuesForCandidate,
  reviewResolutionSnapshot,
} from "@/data/review-issue";
import { buildResolutionPreview, type ResolutionPreview } from "@/data/review-preview";
import { resolveCanonicalIngredientId } from "@/data/published-ingredients";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { triggerPipelineRun } from "@/lib/pipeline-trigger";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getRecipeReviewRepository } from "@/lib/supabase/recipe-review";
import { getReviewResolutionRepository } from "@/lib/supabase/review-resolution";
import { recordReviewAuditEvent } from "@/lib/supabase/review-resolution-audit";

/** Tilstanden `previewIssueResolution` returnerer til klienten (ADR 0149). Serialiserbar. */
export interface PreviewActionState {
  ok: boolean;
  error?: string;
  preview?: ResolutionPreview;
}

/**
 * Felles avslutning: revalidér køen + detaljsiden og hopp tilbake til kandidaten med status-flagg.
 * `opts.openIssueId` ber siden åpne akkurat det problemkortet (gjenåpning, ADR 0160); `opts.anchor`
 * scroller til riktig seksjon så tilbakemeldingen vises der handlingen skjedde.
 */
function finish(
  candidateId: string,
  status: string,
  opts: { openIssueId?: string; anchor?: string } = {},
): never {
  revalidatePath("/admin/gaps");
  revalidatePath(`/admin/pipeline/${candidateId}`);
  // Forsiden er ISR-bufret (revalidate=300); de øvrige oppskriftsflatene er force-dynamic. Tøm
  // forsidebufferen så en godkjent/forkastet oppskrift slår igjennom uten å vente på ny deploy (ADR 0082).
  revalidatePath("/");
  const open = opts.openIssueId ? `&open=${encodeURIComponent(opts.openIssueId)}` : "";
  const anchor = opts.anchor ? `#${opts.anchor}` : "";
  redirect(`/admin/pipeline/${candidateId}?status=${status}${open}${anchor}`);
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
 * Avgi (eller erstatt) admins resolusjon for ÉN review-issue (ADR 0102/0103). `issueId` + `action`
 * kommer fra skjemaet; for `set_quantity` bygges `structuredPayload` fra mengdefeltene. Skrives til
 * Supabase via service_role; apply-CLI-et («apply-review-issues») effektuerer den på fil-køen senere.
 * Én resolusjon per issue – en ny erstatter den forrige (upsert på issue_id).
 */
export async function resolveIssue(formData: FormData): Promise<void> {
  await assertAdminAction();
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  const parsed = parseResolutionForm(formData);
  if (!candidateId || !parsed.ok) finish(candidateId, "issue_error", { anchor: "problemer" });
  const { issueId, action, freeText, structuredPayload, notes } = parsed;

  // Fail-closed (ADR 0170): requeue-drevne handlinger (requeue/set_quantity/choose_match/enter_data/
  // borrow_data/link_subrecipe) forutsetter en re-skåring som bare skjer for `needs_review`-kandidater.
  // Er kandidaten flyttet videre (f.eks. publisert), ville en lagret resolusjon skjult det åpne issuet
  // fra køen (`pendingReviewIssues`) mens apply-laget fail-closer den – datahullet maskert (Codex P1).
  // Belte-og-bukser med UI-filteret (`availableResolutionActions`): avvis lagring også server-side.
  if (isRequeueDrivenAction(action) && !isCandidateAwaitingReview(candidateId)) {
    finish(candidateId, "issue_not_requeueable", { anchor: "problemer" });
  }

  // Kilden oppgir mengden (#609): apply-laget avviser å godta linjen uten, så en lagret beslutning ville
  // bare skjult det åpne problemet.
  if (action === "accept_unspecified") {
    const position = loadReviewIssuesForCandidate(candidateId).find(
      (issue) => issue.id === issueId,
    )?.linePosition;
    const lost = lostSourceQuantities(loadCandidateRecipe(candidateId)?.ingredients ?? []);
    if (position !== undefined && lost.has(position)) {
      finish(candidateId, "issue_source_quantity", { anchor: "problemer" });
    }
  }

  const repo = getReviewResolutionRepository();
  if (!repo) finish(candidateId, "nostore", { anchor: "problemer" });

  let outcome = "issue_ok";
  let auditSnapshot: ReviewResolutionSnapshot | undefined;
  try {
    const built = buildReviewResolution(
      {
        issueId,
        action,
        freeText,
        ...(structuredPayload ? { structuredPayload } : {}),
        notes,
      },
      { id: randomUUID(), now: new Date().toISOString() },
    );
    await repo.upsert(built);
    // Snapshot for audit-loggen bygges fra den VALIDERTE resolusjonen (ADR 0122). Skrives først etter
    // at fasit-raden er lagret, og utenfor outcome-pathen (audit er sekundær, best-effort).
    auditSnapshot = reviewResolutionSnapshot(built, candidateId);
  } catch {
    outcome = "issue_error";
  }
  if (auditSnapshot) {
    await recordReviewAuditEvent({ ...auditSnapshot, ...(await actorFields()) }, "applied");
  }
  finish(candidateId, outcome, { anchor: "problemer" });
}

/** Resultatet av å parse review-skjemaet: enten et validert resolusjons-input eller en feil. */
type ParsedResolutionForm =
  | {
      ok: true;
      issueId: string;
      action: ReviewResolutionActionType;
      freeText: string;
      structuredPayload?: Record<string, unknown>;
      notes: string;
    }
  | { ok: false };

/**
 * Ren parsing/validering av review-skjemaet (delt av `resolveIssue` og `previewIssueResolution`, ADR
 * 0149): SAMME felt-tolkning og validering, så en forhåndsvisning viser nøyaktig det en lagring ville
 * gjort. Returnerer `{ ok: false }` ved ugyldig input i stedet for å redirecte (kalleren avgjør utfallet).
 */
function parseResolutionForm(formData: FormData): ParsedResolutionForm {
  const issueId = String(formData.get("issueId") ?? "").trim();
  const action = ReviewResolutionAction.safeParse(String(formData.get("action") ?? ""));
  if (!issueId || !action.success) return { ok: false };

  // `borrow_data` bruker et eget felt (`borrowSourceId`) for å unngå navnekollisjon med enter_data sin
  // freeText (begge tilbys for missing_nutrition); det mappes til freeText (skjema-kravet) under.
  let freeText = String(formData.get("freeText") ?? "");
  const notes = String(formData.get("notes") ?? "");

  let structuredPayload: Record<string, unknown> | undefined;
  if (action.data === "set_quantity") {
    const displayQuantity = Number(formData.get("displayQuantity"));
    const displayUnit = String(formData.get("displayUnit") ?? "").trim();
    if (!Number.isFinite(displayQuantity) || displayQuantity <= 0 || !displayUnit) {
      return { ok: false };
    }
    const note = String(formData.get("note") ?? "").trim();
    structuredPayload = { displayQuantity, displayUnit, ...(note ? { note } : {}) };
  } else if (action.data === "accept_unspecified") {
    // Godta uten mengde (ADR 0184): valgfri fast formulering («etter smak» osv.).
    const note = String(formData.get("unspecifiedNote") ?? "").trim();
    structuredPayload = note ? { note } : undefined;
  } else if (action.data === "edit_steps") {
    // Steg-retting: admin skriver den korrigerte fremgangsmåten med ETT steg per linje. Tomme linjer
    // hoppes over; en tom liste avvises (apply-laget krever ≥ 1 steg).
    const steps = String(formData.get("steps") ?? "")
      .split("\n")
      .map((step) => step.trim())
      .filter((step) => step.length > 0);
    if (steps.length === 0) return { ok: false };
    // Valgfri korrigert utstyrsliste (ett utstyr per linje) – trengs for å faktisk REPARERE et
    // `missing_equipment`-issue (Codex P2, ADR 0154): uten payloaden lar apply-laget
    // `recipe.equipment` stå urørt, og blockeren ville gjenoppstått ved neste kjøring.
    const equipment = String(formData.get("equipment") ?? "")
      .split("\n")
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
    structuredPayload = { steps, ...(equipment.length > 0 ? { equipment } : {}) };
  } else if (action.data === "enter_data") {
    // Manglende data: admin legger inn et kildebelagt tall. `freeText` (kildeutdraget) kryssjekkes
    // deterministisk mot `value` i apply-laget (ADR 0101/0113).
    // Tomt tall-felt avvises EKSPLISITT: `Number("")` blir 0 (og er finite), så uten denne sjekken
    // ville et blankt felt lagret et 0-bevis og lukket issuet (Codex P2).
    const valueRaw = String(formData.get("value") ?? "").trim();
    const value = Number(valueRaw);
    const unit = EvidenceValueUnit.safeParse(String(formData.get("valueUnit") ?? "").trim());
    const basis = EvidenceValueBasis.safeParse(String(formData.get("valueBasis") ?? "").trim());
    const sourceTitle = String(formData.get("sourceTitle") ?? "").trim();
    const sourceUrl = String(formData.get("sourceUrl") ?? "").trim();
    if (
      !valueRaw ||
      !Number.isFinite(value) ||
      !unit.success ||
      !basis.success ||
      !sourceTitle ||
      !freeText.trim()
    ) {
      return { ok: false };
    }
    // (enhet, grunnlag) må være ett skåringslaget konsumerer – ellers ville resolusjonen lagres og
    // issuet forlate køen, men apply-laget avvise paret (intet bevis skrevet). Valider her (Codex P2).
    if (!allowedBasesForValueUnit(unit.data).includes(basis.data)) {
      return { ok: false };
    }
    structuredPayload = {
      value,
      valueUnit: unit.data,
      valueBasis: basis.data,
      sourceTitle,
      ...(sourceUrl ? { sourceUrl } : {}),
    };
  } else if (action.data === "incorporate_subrecipe") {
    // Sammensatt ingrediens: admin limer inn underoppskriftens tekst i `freeText`; apply-laget legger
    // den i oppskrifts-innboksen. Ingen structuredPayload – kun (ikke-tom) freeText kreves.
    if (!freeText.trim()) return { ok: false };
  } else if (action.data === "borrow_data") {
    // Lån næring: admin oppgir id-en til ingrediensen det lånes fra (eget felt → mappes til freeText).
    const borrowSourceId = String(formData.get("borrowSourceId") ?? "").trim();
    if (!borrowSourceId) return { ok: false };
    freeText = borrowSourceId;
  } else if (action.data === "choose_match") {
    // Usikker match: admin velger riktig kanonisk ingrediens. «Velg match»-feltet er navne-søk
    // (datalist), så nettleseren kan poste et tastet NAVN i stedet for id-en hvis admin ikke valgte et
    // forslag – løs/valider mot korpuset så vi ikke re-nøkler linjen til en ukjent id (Codex P2).
    const raw = String(formData.get("matchedIngredientId") ?? "").trim();
    const matchedIngredientId = resolveCanonicalIngredientId(raw);
    if (!matchedIngredientId) return { ok: false };
    structuredPayload = { matchedIngredientId };
  } else if (action.data === "link_subrecipe") {
    // Lenk til en publisert underoppskrift (ADR 0121): admin bekrefter/oppgir oppskrifts-id-en (ofte
    // forhåndsfylt fra detektorens tittelmatch). Apply-laget setter den på linjen og re-skårer.
    const subRecipeId = String(formData.get("subRecipeId") ?? "").trim();
    if (!subRecipeId) return { ok: false };
    structuredPayload = { subRecipeId };
  }

  return {
    ok: true,
    issueId,
    action: action.data,
    freeText,
    ...(structuredPayload ? { structuredPayload } : {}),
    notes,
  };
}

/**
 * Deterministisk forhåndsvisning av effekten av ÉN foreslått resolusjon FØR den lagres (ADR 0149).
 * Persisterer INGENTING: parser skjemaet (samme validering som lagring), laster kandidatens fulle
 * oppskrift + issue fra fil-køen, bygger en midlertidig resolusjon og regner ut før/etter-diffen
 * (oppskrift + skårer) via `buildResolutionPreview`. `useActionState`-signatur (prevState, formData).
 */
export async function previewIssueResolution(
  _prev: PreviewActionState,
  formData: FormData,
): Promise<PreviewActionState> {
  await assertAdminAction();
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  const parsed = parseResolutionForm(formData);
  if (!candidateId || !parsed.ok) {
    return { ok: false, error: "Fyll ut feltene for den valgte handlingen før forhåndsvisning." };
  }

  const recipe = loadCandidateRecipe(candidateId);
  if (!recipe) {
    return {
      ok: false,
      error: "Fant ikke oppskriftsutkastet for kandidaten – kan ikke forhåndsvise.",
    };
  }
  const issue = loadReviewIssuesForCandidate(candidateId).find((i) => i.id === parsed.issueId);
  if (!issue) {
    return { ok: false, error: "Fant ikke problemet forhåndsvisningen gjelder." };
  }

  try {
    const resolution = buildReviewResolution(
      {
        issueId: parsed.issueId,
        action: parsed.action,
        freeText: parsed.freeText,
        ...(parsed.structuredPayload ? { structuredPayload: parsed.structuredPayload } : {}),
        notes: parsed.notes,
      },
      { id: PREVIEW_RESOLUTION_ID, now: new Date().toISOString() },
    );
    const preview = buildResolutionPreview({
      recipe,
      issue,
      resolution,
      now: new Date().toISOString(),
    });
    return { ok: true, preview };
  } catch {
    return { ok: false, error: "Handlingen er ikke gyldig for dette problemet." };
  }
}

/** Fast id for den midlertidige preview-resolusjonen (persisteres aldri). */
const PREVIEW_RESOLUTION_ID = "00000000-0000-4000-8000-000000000000";

/** Best-effort aktør-felt for audit-loggen (admin er ofte uautentisert; kaster aldri). */
async function actorFields(): Promise<{ reviewedBy?: string }> {
  try {
    const email = (await getAuthenticatedUser())?.email;
    return email ? { reviewedBy: email } : {};
  } catch {
    return {};
  }
}

/**
 * Gjenåpne et avgjort problem for redigering (ADR 0160): sletter Supabase-resolusjonen (issuet er
 * igjen åpent/uavklart – samme mekanikk som angre, ADR 0122), og sender admin tilbake til akkurat
 * det kortet med forrige beslutning forhåndsutfylt fra audit-loggen. Presenteres i UI-et som
 * «gjenåpne og rediger», ikke som en nullstillende angre-knapp.
 */
export async function undoIssueResolution(formData: FormData): Promise<void> {
  await assertAdminAction();
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  const issueId = String(formData.get("issueId") ?? "").trim();
  const repo = getReviewResolutionRepository();
  if (!candidateId || !issueId || !repo)
    finish(candidateId, "issue_error", { anchor: "problemer" });

  let outcome = "issue_reopened";
  let undoneSnapshot: ReviewResolutionSnapshot | undefined;
  try {
    // Les den eksisterende resolusjonen FØR sletting, slik at audit-loggen kan bevare hva som ble
    // angret (ADR 0122). Dette er BEST-EFFORT: `findByIssue` validerer raden mot domeneskjemaet og
    // kan kaste på en malformet/utdatert rad (f.eks. eldre rad uten påkrevd payload). Audit skal aldri
    // hindre at issuet gjenåpnes, så vi sveler en slik feil og fortsetter til sletting (Codex P2).
    let existing: ReviewResolution | null = null;
    try {
      existing = await repo.findByIssue(issueId);
    } catch {
      existing = null;
    }
    // Slettingen av fasit-raden er den faktiske gjenåpningen (issuet blir åpent igjen).
    await repo.deleteByIssue(issueId);
    if (existing) {
      undoneSnapshot = reviewResolutionSnapshot(existing, candidateId);
    }
  } catch {
    outcome = "issue_error";
  }
  if (undoneSnapshot) {
    await recordReviewAuditEvent({ ...undoneSnapshot, ...(await actorFields()) }, "undone");
  }
  finish(candidateId, outcome, {
    anchor: "problemer",
    ...(outcome === "issue_reopened" ? { openIssueId: issueId } : {}),
  });
}

/**
 * «Send til ny kjøring» (ADR 0158/0159): admin bekrefter eksplisitt at oppskriften skal gjennom en
 * ny kjøring NÅ, og systemet varsler Routinens API-trigger (`triggerPipelineRun` – best-effort,
 * kaster aldri). Utfallet vises ærlig på siden: varslet / ikke slått på i miljøet / kom ikke fram.
 * Beslutningene er allerede trygt lagret uansett – tidsplan-kjøringen er alltid fallback.
 */
export async function requestPipelineRun(formData: FormData): Promise<void> {
  await assertAdminAction();
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  if (!candidateId) finish(candidateId, "run_failed", { anchor: "ny-kjoring" });
  const title = String(formData.get("recipeTitle") ?? "").trim();
  const label = title ? `«${title}» (${candidateId})` : candidateId;
  const result = await triggerPipelineRun(
    `Admin har vurdert oppskriften ${label} og ber om ny kjøring: kjør «pnpm pipeline apply-review-issues» og deretter pipelinen for kandidaten.`,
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
