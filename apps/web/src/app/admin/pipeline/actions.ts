"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  EvidenceValueBasis,
  EvidenceValueUnit,
  RecipeReviewDecisionType,
  ReviewResolutionAction,
  allowedBasesForValueUnit,
  openBlockerIssues,
  type ReviewResolution,
  type ReviewResolutionSnapshot,
} from "@etisk-mat/domain";
import { buildRecipeReviewDecision, isCandidateAwaitingReview } from "@/data/recipe-review";
import {
  buildReviewResolution,
  loadReviewIssuesForCandidate,
  reviewResolutionSnapshot,
} from "@/data/review-issue";
import { resolveCanonicalIngredientId } from "@/data/published-ingredients";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { getRecipeReviewRepository } from "@/lib/supabase/recipe-review";
import { getReviewResolutionRepository } from "@/lib/supabase/review-resolution";
import { recordReviewAuditEvent } from "@/lib/supabase/review-resolution-audit";

/** Felles avslutning: revalidér køen + detaljsiden og hopp tilbake til kandidaten med status-flagg. */
function finish(candidateId: string, status: string): never {
  revalidatePath("/admin/pipeline");
  revalidatePath(`/admin/pipeline/${candidateId}`);
  // Forsiden er ISR-bufret (revalidate=300); de øvrige oppskriftsflatene er force-dynamic. Tøm
  // forsidebufferen så en godkjent/forkastet oppskrift slår igjennom uten å vente på ny deploy (ADR 0082).
  revalidatePath("/");
  redirect(`/admin/pipeline/${candidateId}?status=${status}`);
}

/**
 * Avgi (eller erstatt) admins review-beslutning for én oppskriftskandidat (ADR 0082). `decision`
 * (approved/rejected) og eventuelle `notes` kommer fra skjemaet; id-en settes server-side (UUID),
 * aldri fra klienten. Skriver til Supabase via service_role (uautentisert admin foreløpig). Én
 * beslutning per kandidat – en ny erstatter den forrige (upsert).
 */
export async function decideRecipe(formData: FormData): Promise<void> {
  await assertAdminAction();
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  const decisionRaw = String(formData.get("decision") ?? "");
  const notes = String(formData.get("notes") ?? "");
  const overrideBlockers = String(formData.get("overrideBlockers") ?? "") === "1";

  const decision = RecipeReviewDecisionType.safeParse(decisionRaw);
  if (!candidateId || !decision.success) finish(candidateId, "error");

  // Avvis utdaterte/manipulerte skjemaer: kandidaten må fortsatt stå til vurdering i fil-køen, ellers
  // ville vi lagret en skjult/foreldreløs beslutning et senere pipeline-steg kunne konsumere (Codex P2).
  if (!isCandidateAwaitingReview(candidateId)) finish(candidateId, "stale");

  // Blokker-bevisst overstyring (ADR 0148): en godkjenning omgår publiseringsgaten (applyRecipeReviews,
  // ADR 0082) og publiserer oppskriftsFILA SOM DEN ER – MED eventuelle uløste blokkere (udefinert mengde
  // m.m.). Les åpne blokkere fra selve issue-artefaktet (ikke fra Supabase-resolusjonene): en lagret, men
  // ikke-anvendt resolusjon endrer ikke fila før `apply-review-issues` kjører, så den skal ikke skjule
  // blokkeren (Codex P1). Krev at admin eksplisitt overstyrer – ellers avvises godkjenningen (også
  // defensivt mot stale/manipulerte skjemaer). Antall overstyrte blokkere føres i beslutningens notat.
  let overriddenBlockerCount = 0;
  if (decision.data === "approved") {
    const openBlockers = openBlockerIssues(loadReviewIssuesForCandidate(candidateId));
    if (openBlockers.length > 0 && !overrideBlockers) finish(candidateId, "blockers_open");
    overriddenBlockerCount = openBlockers.length;
  }

  const repo = getRecipeReviewRepository();
  if (!repo) finish(candidateId, "nostore");

  let outcome = "ok";
  try {
    // Dokumentér overstyringen i beslutningens notat, så den varige Supabase-raden + audit-loggen viser
    // at oppskriften ble publisert tross uløste blokkere (provenance – ADR 0148).
    const marker =
      overriddenBlockerCount > 0
        ? `[Overstyrte ${overriddenBlockerCount} uløst${overriddenBlockerCount === 1 ? " blokker" : "e blokkere"} ved publisering]`
        : "";
    const decisionNotes = marker ? (notes ? `${marker} ${notes}` : marker) : notes;
    const built = buildRecipeReviewDecision(
      { candidateId, decision: decision.data, notes: decisionNotes },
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
  const issueId = String(formData.get("issueId") ?? "").trim();
  const action = ReviewResolutionAction.safeParse(String(formData.get("action") ?? ""));
  if (!candidateId || !issueId || !action.success) finish(candidateId, "issue_error");

  // `borrow_data` bruker et eget felt (`borrowSourceId`) for å unngå navnekollisjon med enter_data sin
  // freeText (begge tilbys for missing_nutrition); det mappes til freeText (skjema-kravet) under.
  let freeText = String(formData.get("freeText") ?? "");
  const notes = String(formData.get("notes") ?? "");

  let structuredPayload: Record<string, unknown> | undefined;
  if (action.data === "set_quantity") {
    const displayQuantity = Number(formData.get("displayQuantity"));
    const displayUnit = String(formData.get("displayUnit") ?? "").trim();
    if (!Number.isFinite(displayQuantity) || displayQuantity <= 0 || !displayUnit) {
      finish(candidateId, "issue_error");
    }
    const note = String(formData.get("note") ?? "").trim();
    structuredPayload = { displayQuantity, displayUnit, ...(note ? { note } : {}) };
  } else if (action.data === "edit_steps") {
    // Steg-retting: admin skriver den korrigerte fremgangsmåten med ETT steg per linje. Tomme linjer
    // hoppes over; en tom liste avvises (apply-laget krever ≥ 1 steg).
    const steps = String(formData.get("steps") ?? "")
      .split("\n")
      .map((step) => step.trim())
      .filter((step) => step.length > 0);
    if (steps.length === 0) finish(candidateId, "issue_error");
    structuredPayload = { steps };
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
      finish(candidateId, "issue_error");
    }
    // (enhet, grunnlag) må være ett skåringslaget konsumerer – ellers ville resolusjonen lagres og
    // issuet forlate køen, men apply-laget avvise paret (intet bevis skrevet). Valider her (Codex P2).
    if (!allowedBasesForValueUnit(unit.data).includes(basis.data)) {
      finish(candidateId, "issue_error");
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
    if (!freeText.trim()) finish(candidateId, "issue_error");
  } else if (action.data === "borrow_data") {
    // Lån næring: admin oppgir id-en til ingrediensen det lånes fra (eget felt → mappes til freeText).
    const borrowSourceId = String(formData.get("borrowSourceId") ?? "").trim();
    if (!borrowSourceId) finish(candidateId, "issue_error");
    freeText = borrowSourceId;
  } else if (action.data === "choose_match") {
    // Usikker match: admin velger riktig kanonisk ingrediens. «Velg match»-feltet er navne-søk
    // (datalist), så nettleseren kan poste et tastet NAVN i stedet for id-en hvis admin ikke valgte et
    // forslag – løs/valider mot korpuset så vi ikke re-nøkler linjen til en ukjent id (Codex P2).
    const raw = String(formData.get("matchedIngredientId") ?? "").trim();
    const matchedIngredientId = resolveCanonicalIngredientId(raw);
    if (!matchedIngredientId) finish(candidateId, "issue_error");
    structuredPayload = { matchedIngredientId };
  } else if (action.data === "link_subrecipe") {
    // Lenk til en publisert underoppskrift (ADR 0121): admin bekrefter/oppgir oppskrifts-id-en (ofte
    // forhåndsfylt fra detektorens tittelmatch). Apply-laget setter den på linjen og re-skårer.
    const subRecipeId = String(formData.get("subRecipeId") ?? "").trim();
    if (!subRecipeId) finish(candidateId, "issue_error");
    structuredPayload = { subRecipeId };
  }

  const repo = getReviewResolutionRepository();
  if (!repo) finish(candidateId, "nostore");

  let outcome = "issue_ok";
  let auditSnapshot: ReviewResolutionSnapshot | undefined;
  try {
    const built = buildReviewResolution(
      {
        issueId,
        action: action.data,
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
  finish(candidateId, outcome);
}

/** Best-effort aktør-felt for audit-loggen (admin er ofte uautentisert; kaster aldri). */
async function actorFields(): Promise<{ reviewedBy?: string }> {
  try {
    const email = (await getAuthenticatedUser())?.email;
    return email ? { reviewedBy: email } : {};
  } catch {
    return {};
  }
}

/** Angre en issue-resolusjon: sletter Supabase-raden for issuet (issuet er igjen åpent/uavklart). */
export async function undoIssueResolution(formData: FormData): Promise<void> {
  await assertAdminAction();
  const candidateId = String(formData.get("candidateId") ?? "").trim();
  const issueId = String(formData.get("issueId") ?? "").trim();
  const repo = getReviewResolutionRepository();
  if (!candidateId || !issueId || !repo) finish(candidateId, "issue_error");

  let outcome = "issue_undone";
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
    // Slettingen av fasit-raden er den faktiske angre-operasjonen (issuet blir åpent igjen).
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
  finish(candidateId, outcome);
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
