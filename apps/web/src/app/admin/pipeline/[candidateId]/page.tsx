import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  auditEntriesForIssue,
  openBlockerIssues,
  isSystemHandledDataGapIssue,
  parseAgentRejectionNotes,
  planReviewResolutions,
  type EvidenceItem,
  type ReviewIssue,
  type ReviewResolution,
  type ReviewResolutionAuditEntry,
} from "@etisk-mat/domain";
import { Icon } from "@etisk-mat/ui";
import { AnimatedDetails } from "@/components/AnimatedDetails";
import { RecipeDetail } from "@/components/RecipeDetail";
import {
  loadCandidateIngredientNames,
  loadCandidateRecipe,
  loadRecipeReviewDetail,
  type CandidateIngredientNames,
} from "@/data/recipe-review";
import { resolveIssueIngredientName, reviewIssueHeadline } from "@/data/review-issue-name";
import {
  DECISION_ACTION_LABEL,
  decisionNextStepText,
  describeDecisionInput,
  sortIssuesForCards,
} from "@/data/review-decision-summary";
import {
  availableResolutionActions,
  loadReviewIssuesForCandidate,
  pendingEditorIssues,
} from "@/data/review-issue";
import { groupRecipeDataGaps, type RecipeDataGap } from "@/data/ingredient-gaps-core";
import { loadRecipeDataGaps } from "@/data/recipe-readiness";
import { canonicalIngredientOptions } from "@/data/published-ingredients";
import { applyRecipeOverride } from "@/data/recipe-override";
import { ReviewIssueForm, type PreviousResolutionInput } from "../_components/ReviewIssueForm";
import { IssueAccordion, type IssueAccordionCard } from "../_components/IssueAccordion";
import { ScrollToSection } from "../_components/ScrollToSection";
import { buildRecipeAdminData } from "@/lib/recipe-admin-data";
import { deriveLabels, ingredientNameById, pipelineRecipeView } from "@/lib/recipe-data";
import { resolveGuidedSteps } from "@/lib/guided-steps";
import { getRecipeReviewRepository } from "@/lib/supabase/recipe-review";
import { loadActiveRecipeOverrides } from "@/lib/supabase/recipe-override";
import { loadReviewResolutions } from "@/lib/supabase/review-resolution";
import { loadAuditEntriesForCandidate } from "@/lib/supabase/review-resolution-audit";
import { BackLink, Pill } from "../../_components/admin-ui";
import { candidateStatusLabel, GAP_DIMENSION_LABEL } from "../../_components/labels";
import {
  decideRecipe,
  makeRecipeLive,
  requestPipelineRun,
  undoIssueResolution,
  undoRecipeDecision,
} from "../actions";
import { loadCatalogVisibility } from "@/data/live-catalog-status";
import { ConfirmSubmitButton } from "../../_components/ConfirmSubmitButton";
import { FormBusyIndicator } from "../../_components/FormBusyIndicator";

export const metadata: Metadata = {
  title: "Vurder oppskrift (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser admins beslutning fra Supabase + kandidaten fra fil-køen per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

// «Gjør synlig på nettstedet» (server-handlingen `makeRecipeLive`) kjøres fra denne ruten og gjør en del
// sekvensielle databaseskrivinger (grunnlagsdata + oppskriften). Den kan ta lengre tid enn standard
// serverless-timeout (10 s), som ellers ville drept forespørselen før den rakk å svare – da fikk admin
// hverken bekreftelse eller feilmelding. Gi den opptil 60 s (ADR 0172).
export const maxDuration = 60;

const DECISION_LABEL: Record<string, string> = {
  approved: "Godkjent for publisering",
  rejected: "Forkastet",
};

/** Status-tilbakemeldinger, med hvilken seksjon de hører hjemme i (vises der handlingen skjedde). */
const STATUS_BANNER: Record<
  string,
  { tone: string; text: string; section: "top" | "issues" | "run" }
> = {
  ok: {
    tone: "bg-green-50 text-green-800 border-green-200",
    text: "Beslutningen er lagret.",
    section: "top",
  },
  undone: {
    tone: "bg-gray-50 text-gray-700 border-gray-200",
    text: "Beslutningen er angret – oppskriften er tilbake i køen.",
    section: "top",
  },
  nostore: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Databasen er ikke tilgjengelig i dette miljøet – beslutningen ble ikke lagret.",
    section: "top",
  },
  stale: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Kandidaten står ikke lenger til vurdering (pipelinen har flyttet den) – beslutningen ble ikke lagret.",
    section: "top",
  },
  approval_retired: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Vanlig godkjenning er avviklet. Oppskriften publiseres av seg selv når problemene er løst og en ny kjøring godkjenner den. Vil du publisere likevel, bruk «Overstyr og publiser likevel».",
    section: "top",
  },
  error: {
    tone: "bg-red-50 text-red-800 border-red-200",
    text: "Klarte ikke å lagre beslutningen. Prøv igjen.",
    section: "top",
  },
  issue_ok: {
    tone: "bg-green-50 text-green-800 border-green-200",
    text: "Beslutningen er lagret – kortet er grønt og viser hva som skjer videre.",
    section: "issues",
  },
  issue_reopened: {
    tone: "bg-blue-50 text-blue-800 border-blue-200",
    text: "Problemet er gjenåpnet for redigering – det du la inn sist er fylt inn i skjemaet.",
    section: "issues",
  },
  issue_not_requeueable: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Denne beslutningen krever at retten settes opp på nytt, men retten er allerede publisert – den ble derfor ikke lagret, og problemet står fortsatt åpent. Manglende data på publiserte retter fylles inn automatisk når nye kilder kommer på plass.",
    section: "issues",
  },
  issue_error: {
    tone: "bg-red-50 text-red-800 border-red-200",
    text: "Klarte ikke å lagre beslutningen for problemet. Sjekk feltene og prøv igjen.",
    section: "issues",
  },
  run_sent: {
    tone: "bg-green-50 text-green-800 border-green-200",
    text: "Systemet er varslet og setter oppskriften opp på nytt ved neste kjøring (starter normalt innen kort tid).",
    section: "run",
  },
  run_skipped: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Automatisk varsling er ikke slått på i dette miljøet. Beslutningene er trygt lagret, og oppskriften tas ved neste planlagte kjøring.",
    section: "run",
  },
  run_failed: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Varselet kom ikke fram til systemet. Beslutningene er trygt lagret, og oppskriften tas uansett ved neste planlagte kjøring.",
    section: "run",
  },
};

function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  // `scroll-mt-28`: ved auto-scroll til seksjonen (ScrollToSection) skal overskrift + banner ikke
  // legge seg bak den klebrige toppmenyen.
  return (
    <section className="mt-8 scroll-mt-28" {...(id ? { id } : {})}>
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function StatusBanner({ status }: { status?: string }) {
  const banner = status ? STATUS_BANNER[status] : undefined;
  if (!banner) return null;
  return <p className={`mt-4 rounded-lg border p-3 text-sm ${banner.tone}`}>{banner.text}</p>;
}

/**
 * Tilbakemelding når «gjør synlig»-handlingen IKKE lyktes (ADR 0172). Suksess bekreftes av den grønne
 * steady-state-boksen i seksjonen (oppskriften er da faktisk synlig), så den har ingen `live_ok`-variant
 * her – det ville gitt to identiske grønne paneler. Menneskelig norsk, aldri en stacktrace.
 */
function LiveStatusBanner({ status }: { status?: string }) {
  if (!status?.startsWith("live_")) return null;
  const amber = "bg-amber-50 text-amber-800 border-amber-200";
  const map: Record<string, { tone: string; text: ReactNode }> = {
    live_not_allowlisted: {
      tone: amber,
      text: "Oppskriften er publisert, men er ikke godkjent for den offentlige katalogen ennå. Dette ordnes automatisk av systemet.",
    },
    live_not_published: {
      tone: amber,
      text: "Oppskriften er ikke klar til å vises i katalogen ennå.",
    },
    live_disabled: {
      tone: amber,
      text: "Denne funksjonen er ikke slått på i dette miljøet ennå. Beskjed er sendt – prøv igjen senere.",
    },
    live_nostore: {
      tone: amber,
      text: "Databasen er ikke tilgjengelig i dette miljøet – oppskriften ble ikke gjort synlig.",
    },
    live_waiting_data: {
      tone: amber,
      text: "Noen ingredienser mangler fortsatt data. Systemet fyller det inn selv, og oppskriften kan vises når alt er på plass.",
    },
    live_blocked_data: {
      tone: amber,
      text: "Oppskriften kunne ikke gjøres synlig automatisk – det ser ut til å mangle noe data. Systemet må se på den før den kan vises. Å prøve igjen hjelper ikke.",
    },
    live_error: {
      tone: "bg-red-50 text-red-800 border-red-200",
      text: "Noe gikk galt – prøv igjen.",
    },
  };
  const banner = map[status];
  if (!banner) return null;
  return <p className={`mt-3 rounded-lg border p-3 text-sm ${banner.tone}`}>{banner.text}</p>;
}

/** Kort oversikt over åpne datahull, gruppert per område («Klima: Vann, Laurbærblad»). */
function DataGapSummary({ gaps }: { gaps: readonly RecipeDataGap[] }) {
  const groups = groupRecipeDataGaps(gaps);
  if (groups.length === 0) return null;
  return (
    <ul className="mt-2 list-disc space-y-0.5 pl-6 text-sm text-gray-700">
      {groups.map((group) => (
        <li key={group.dimension}>
          {GAP_DIMENSION_LABEL[group.dimension]}: {group.names.join(", ")}
        </li>
      ))}
    </ul>
  );
}

/** Chip i kort-overskriften: rød «Må løses», gul «Bør sjekkes», grønn «Avgjort». */
function severityChip(issue: ReviewIssue, decided: boolean): ReactNode {
  if (decided) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">
        <Icon name="check" size={11} /> Avgjort
      </span>
    );
  }
  return issue.severity === "blocker" ? (
    <span className="shrink-0 rounded bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">
      Må løses
    </span>
  ) : (
    <span className="shrink-0 rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
      Bør sjekkes
    </span>
  );
}

/** Innholdet i et AVGJORT (grønt) kort: hva som ble besluttet, hva som skjer videre, og gjenåpning. */
function DecidedIssueBody({
  candidateId,
  issue,
  resolution,
}: {
  candidateId: string;
  issue: ReviewIssue;
  resolution: ReviewResolution;
}) {
  const inputLines = describeDecisionInput(resolution, ingredientNameById);
  return (
    <div className="text-sm text-gray-800">
      <p className="font-medium text-green-900">
        Din beslutning: {DECISION_ACTION_LABEL[resolution.action] ?? resolution.action}
      </p>
      {inputLines.length > 0 ? (
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-gray-700">
          {inputLines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      ) : null}
      <div className="mt-2 rounded border border-green-200 bg-white/70 p-2 text-xs text-gray-700">
        <span className="font-medium text-gray-900">Hva skjer videre: </span>
        {decisionNextStepText(resolution)}
      </div>
      <form action={undoIssueResolution} className="mt-3">
        <input type="hidden" name="candidateId" value={candidateId} />
        <input type="hidden" name="issueId" value={issue.id} />
        <FormBusyIndicator />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded border border-green-300 bg-white px-2.5 py-1 text-xs font-medium text-green-900 hover:bg-green-100"
        >
          <Icon name="swap" size={12} /> Gjenåpne og rediger
        </button>
        <span className="ml-2 text-xs text-gray-500">
          Åpner kortet igjen med det du la inn sist ferdig utfylt.
        </span>
      </form>
    </div>
  );
}

/** Siste lagrede input for et issue fra audit-loggen (til forhåndsutfylling ved gjenåpning). */
function previousInputFromAudit(
  auditEntries: readonly ReviewResolutionAuditEntry[],
  issueId: string,
): PreviousResolutionInput | undefined {
  const lastApplied = auditEntriesForIssue(auditEntries, issueId).find(
    (entry) => entry.event === "applied",
  );
  if (!lastApplied) return undefined;
  return {
    action: lastApplied.action,
    ...(lastApplied.freeText !== undefined ? { freeText: lastApplied.freeText } : {}),
    ...(lastApplied.structuredPayload !== undefined
      ? { structuredPayload: lastApplied.structuredPayload }
      : {}),
    ...(lastApplied.notes !== undefined ? { notes: lastApplied.notes } : {}),
  };
}

/** Hva som er avgjort for oppskriften, og av hvem (ADR 0189). Agentkontrollens grunn vises for seg. */
function DecisionInsight({
  candidateId,
  label,
  notes,
  reviewedBy,
}: {
  candidateId: string;
  label: string;
  notes: string | null;
  reviewedBy: string | null;
}) {
  const agent = parseAgentRejectionNotes(notes);
  return (
    <div className="em-card p-4">
      <p className="text-sm text-gray-900">
        {agent ? "Forkastet av agentkontrollen" : "Avgjort"}:{" "}
        <span className="font-medium">{agent ? agent.reason : label}</span>
      </p>
      {agent ? (
        <>
          {agent.rationale ? (
            <p className="mt-1 text-sm text-gray-600">Begrunnelse: {agent.rationale}</p>
          ) : null}
          {agent.review ? (
            <p className="mt-1 text-sm text-gray-600">Uavhengig kontroll: {agent.review}</p>
          ) : null}
        </>
      ) : notes ? (
        <p className="mt-1 text-sm text-gray-600">{notes}</p>
      ) : null}
      {reviewedBy && !agent ? <p className="mt-1 text-xs text-gray-500">Av: {reviewedBy}</p> : null}
      <p className="mt-2 text-xs text-gray-500">Beslutningen tas i bruk ved neste kjøring.</p>
      <form action={undoRecipeDecision} className="mt-3">
        <input type="hidden" name="candidateId" value={candidateId} />
        <FormBusyIndicator />
        <ConfirmSubmitButton
          confirmText="Angre beslutningen? Oppskriften legges tilbake i køen."
          className="text-xs text-gray-500 hover:text-gray-800 hover:underline"
        >
          Angre beslutning
        </ConfirmSubmitButton>
      </form>
    </div>
  );
}

export default async function AdminRecipeReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ candidateId: string }>;
  searchParams: Promise<{ status?: string; open?: string }>;
}) {
  const { candidateId } = await params;
  const { status, open } = await searchParams;
  const detail = loadRecipeReviewDetail(candidateId);
  if (!detail) notFound();

  const repo = getRecipeReviewRepository();
  const decision = repo ? await repo.findByCandidate(candidateId).catch(() => null) : null;
  const title = detail.recipe?.title ?? detail.candidate.sourceTitle ?? candidateId;
  const bannerSection = status ? STATUS_BANNER[status]?.section : undefined;

  // Review-issues (ADR 0102/0103): fil-artefaktene + admins resolusjoner (Supabase). Kortene viser
  // åpne problemer (rød/gul) og avgjorte (grønn – har en lagret resolusjon).
  const issues = loadReviewIssuesForCandidate(candidateId);
  const issueIds = new Set(issues.map((issue) => issue.id));
  const resolutions =
    issues.length > 0
      ? (await loadReviewResolutions()).filter((resolution) => issueIds.has(resolution.issueId))
      : [];
  const resolutionByIssue = new Map(
    resolutions.map((resolution) => [resolution.issueId, resolution]),
  );
  // Bare det redaktøren skal ta stilling til: datahull i ingrediensene løser systemet selv (ADR 0190) og
  // vises i stedet som en rolig oversikt fra de levende hullene (`dataGaps` under).
  const openIssues = pendingEditorIssues(issues, resolutions);
  // Åpne blokkere (ADR 0148): godkjenning omgår publiseringsgaten (ADR 0082) og publiserer oppskriftsfila
  // som den er, så disse manglene ville fulgt med. Signalet leses fra selve issue-artefaktet, ikke fra
  // Supabase-resolusjonene: en lagret, men ikke-anvendt resolusjon endrer ikke fila før pipelinen kjører
  // på nytt, og skal derfor ikke skjule advarselen (Codex P1).
  const openBlockers = openBlockerIssues(issues);

  // Audit-loggen (ADR 0122) brukes nå til å forhåndsutfylle gjenåpnede kort (siste lagrede input) –
  // tilbakemeldingen bor på selve kortene, ikke i en egen historikk-seksjon (ADR 0160).
  const auditEntries = await loadAuditEntriesForCandidate(candidateId);
  const ingredientNames: CandidateIngredientNames = loadCandidateIngredientNames(candidateId);

  // ── Oppskriften «slik den blir» (ADR 0160): fil-oppskriften + lagrede beslutninger + admin-overlegg ──
  // Beslutningene overlegges DETERMINISTISK med samme planlegger som worker-apply (ADR 0149), slik at
  // lagrede beslutninger («sett mengde», «fjern» …) vises umiddelbart i oppskriften øverst – selv om
  // selve fila først endres ved neste pipeline-kjøring. `enter_data`-bevis injiseres i skåringen på
  // samme måte som effekt-forhåndsvisningen gjør det.
  const fileRecipe = loadCandidateRecipe(candidateId);
  let effectiveRecipe = fileRecipe;
  const extraEvidence = new Map<string, EvidenceItem[]>();
  let requeuePending = false;
  if (fileRecipe && resolutions.length > 0) {
    try {
      const plan = planReviewResolutions(fileRecipe, issues, resolutions, new Date().toISOString());
      effectiveRecipe = plan.recipe;
      requeuePending = plan.requeue;
      for (const evidence of plan.evidenceToWrite) {
        if (evidence.subjectType !== "ingredient" || evidence.subjectId === undefined) continue;
        const list = extraEvidence.get(evidence.subjectId) ?? [];
        list.push(evidence);
        extraEvidence.set(evidence.subjectId, list);
      }
    } catch {
      // En malformet lagret beslutning skal aldri velte vurderingssiden – vis fil-oppskriften uten
      // beslutnings-overlegget (apply-laget håndhever uansett de samme kravene ved neste kjøring).
      effectiveRecipe = fileRecipe;
    }
  }
  // Admin-overlegget (ADR 0152/0159) anvendes SIST: det er admins direkte redigering, lagret fra
  // nøyaktig denne visningen, og samme overlegg følger oppskriften etter publisering.
  const overrides = await loadActiveRecipeOverrides();
  const override = fileRecipe ? overrides.get(fileRecipe.id) : undefined;
  if (effectiveRecipe && override) {
    try {
      effectiveRecipe = applyRecipeOverride(effectiveRecipe, override);
    } catch {
      // Et ugyldig overlegg skal aldri velte vurderingssiden – vis oppskriften uten det.
    }
  }

  // Full visningsmodell (samme som den ferdige oppskriftssiden). Kan feile for utkast med ingredienser
  // utenfor referansekorpuset – da degraderer vi ærlig til den enkle tekstvisningen under.
  const canEditCandidate = detail.candidate.status === "needs_review";

  // Synlighet i katalogen (ADR 0172): en `published` oppskrift kan stå strandet mellom vurderingskøen
  // og katalogen (den leses live fra Supabase, som ikke seedes automatisk). Slå opp om den er
  // allowlistet + faktisk live, så vi kan tilby «gjør synlig»-knappen (eller bekrefte at den er synlig).
  const catalogVisibility =
    detail.candidate.status === "published" && fileRecipe
      ? await loadCatalogVisibility(fileRecipe.id)
      : null;
  // Publiseringsklar (ADR 0190): åpne datahull i oppskriftens ingredienser, målt levende.
  const dataGaps: RecipeDataGap[] =
    detail.candidate.status === "rejected" ? [] : await loadRecipeDataGaps(candidateId);

  let recipePreview: ReactNode = null;
  if (effectiveRecipe) {
    try {
      const view = pipelineRecipeView(
        effectiveRecipe,
        undefined,
        undefined,
        undefined,
        extraEvidence,
      );
      const adminData = canEditCandidate
        ? await buildRecipeAdminData(effectiveRecipe, { kind: "candidate", candidateId })
        : null;
      recipePreview = (
        <RecipeDetail
          recipe={view}
          chips={deriveLabels(view)}
          guidedSteps={resolveGuidedSteps(effectiveRecipe)}
          admin={adminData}
          adminPreview
        />
      );
    } catch {
      recipePreview = null;
    }
  }

  // ── Problemkortene (trekkspill): blokkere øverst; avgjorte kort blir grønne på plass ──
  // Uavgjorte datahull-kort vises ikke: de er ikke et spørsmål til redaktøren (ADR 0190). Allerede
  // avgjorte kort står som før, så historikken ikke forsvinner.
  const cardIssues = sortIssuesForCards(
    issues.filter(
      (issue) =>
        resolutionByIssue.has(issue.id) ||
        (issue.status === "open" && !isSystemHandledDataGapIssue(issue)),
    ),
  );
  const isUndecided = (issue: ReviewIssue) =>
    issue.status === "open" && !resolutionByIssue.has(issue.id);
  const openParamValid = typeof open === "string" && cardIssues.some((issue) => issue.id === open);
  const initialOpenId = openParamValid ? open! : (cardIssues.find(isUndecided)?.id ?? null);

  const cards: IssueAccordionCard[] = cardIssues.map((issue) => {
    const resolution = resolutionByIssue.get(issue.id);
    const ingredientName = resolveIssueIngredientName(issue, ingredientNames);
    const headline = reviewIssueHeadline(issue, ingredientName);
    return {
      id: issue.id,
      tone: resolution ? "decided" : issue.severity === "blocker" ? "blocker" : "warning",
      summary: (
        <>
          {severityChip(issue, resolution !== undefined)}
          <span className="text-sm font-medium text-gray-900">{headline}</span>
          {resolution ? (
            <span className="hidden text-xs text-green-800 sm:inline">
              {DECISION_ACTION_LABEL[resolution.action] ?? resolution.action}
            </span>
          ) : null}
        </>
      ),
      children: resolution ? (
        <DecidedIssueBody candidateId={candidateId} issue={issue} resolution={resolution} />
      ) : (
        <ReviewIssueForm
          candidateId={candidateId}
          issue={issue}
          actions={availableResolutionActions(issue.kind, canEditCandidate)}
          ingredientOptions={canonicalIngredientOptions}
          ingredientName={ingredientName}
          previous={previousInputFromAudit(auditEntries, issue.id)}
        />
      ),
    };
  });
  const decidedCount = cardIssues.length - cardIssues.filter(isUndecided).length;

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <BackLink href="/admin/gaps">Mangler og forslag</BackLink>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-gray-900">{title}</h1>
        {(() => {
          const statusView = candidateStatusLabel(detail.candidate.status);
          return <Pill tone={statusView.tone}>{statusView.label}</Pill>;
        })()}
      </div>
      <p className="mt-1 break-all text-xs text-gray-500">{detail.candidate.sourceUrl}</p>

      {bannerSection === "top" ? <StatusBanner status={status} /> : null}
      {/* Next dropper #anker ved server-action-redirect – rull klient-side til seksjonen med banneret. */}
      {bannerSection === "issues" || bannerSection === "run" ? (
        <ScrollToSection
          targetId={bannerSection === "issues" ? "problemer" : "ny-kjoring"}
          nonce={Date.now()}
        />
      ) : null}
      {status?.startsWith("live_") ? (
        <ScrollToSection targetId="synlighet" nonce={Date.now()} />
      ) : null}

      {/* Oppskriften slik den blir seende ut – samme visning som den ferdige oppskriftssiden, med
          innebygd redigering (ADR 0152/0159). */}
      <Section id="oppskrift" title="Slik blir oppskriften">
        <p className="text-sm text-gray-600">
          Dette er oppskriften slik den vil se ut for besøkende, med beslutningene dine regnet inn.
          {canEditCandidate
            ? " Du kan endre steg, ingredienser og detaljer direkte med «Rediger oppskriften»."
            : ""}
        </p>
        {recipePreview ? (
          <div className="mt-3 rounded-2xl border border-gray-200 bg-white px-3 py-2 sm:px-5">
            {recipePreview}
          </div>
        ) : detail.recipe ? (
          <div className="mt-3 rounded-2xl border border-gray-200 bg-white p-4">
            <p className="text-sm text-amber-800">
              Full forhåndsvisning er ikke tilgjengelig for denne kandidaten ennå (en eller flere
              ingredienser mangler i registeret) – her er en forenklet visning.
            </p>
            <p className="mt-3 text-sm text-gray-600">{detail.recipe.servings} porsjoner</p>
            {detail.recipe.ingredientLines.length > 0 ? (
              <>
                <p className="mt-3 text-sm font-medium text-gray-900">Ingredienser</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-6 text-sm text-gray-700">
                  {detail.recipe.ingredientLines.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {detail.recipe.steps.length > 0 ? (
              <>
                <p className="mt-4 text-sm font-medium text-gray-900">Fremgangsmåte</p>
                <ol className="mt-1 list-decimal space-y-0.5 pl-6 text-sm text-gray-700">
                  {detail.recipe.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </>
            ) : null}
          </div>
        ) : (
          <p className="mt-3 rounded-lg border border-dashed border-gray-200 bg-gray-50 p-4 text-sm text-gray-600">
            Fant ikke oppskriftsutkastet i køen for denne kandidaten.
          </p>
        )}
        {detail.recipe?.sourcePublisher || detail.recipe?.sourceLicense ? (
          <p className="mt-2 text-xs text-gray-500">
            Kilde: {detail.recipe.sourcePublisher}
            {detail.recipe.sourceLicense ? ` – ${detail.recipe.sourceLicense}` : ""}
          </p>
        ) : null}
      </Section>

      {/* Synlighet i katalogen (ADR 0172): ett-klikks «gjør synlig» for en ferdig publisert oppskrift
          som ennå ikke leses live fra databasen. Vises kun for publiserte kandidater. */}
      {detail.candidate.status === "published" ? (
        <Section id="synlighet" title="Synlighet i katalogen">
          <LiveStatusBanner status={status} />
          {catalogVisibility?.isLive ? (
            <div className="mt-1 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-900">
              <p className="font-medium">
                {status === "live_ok"
                  ? "Oppskriften er nå synlig i katalogen."
                  : "Oppskriften er synlig i katalogen."}
              </p>
              <p className="mt-1">Besøkende finner den blant oppskriftene på nettstedet.</p>
              {fileRecipe ? (
                <Link
                  href={`/oppskrifter/${fileRecipe.slug}`}
                  className="mt-2 inline-block font-medium text-green-800 underline"
                >
                  Se oppskriften på nettstedet →
                </Link>
              ) : null}
            </div>
          ) : catalogVisibility?.isAllowlisted && dataGaps.length > 0 ? (
            <div className="mt-1 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-700">
              <p className="font-medium text-gray-900">
                Nesten klar – systemet fyller inn det siste.
              </p>
              <p className="mt-1">
                Noen ingredienser mangler fortsatt data. Systemet henter det selv fra godkjente
                kilder, og knappen for å vise oppskriften kommer her når alt er på plass. Du trenger
                ikke gjøre noe.
              </p>
              <DataGapSummary gaps={dataGaps} />
            </div>
          ) : catalogVisibility?.isAllowlisted ? (
            <div className="mt-1 rounded-lg border border-gray-200 bg-gray-50 p-4">
              <p className="text-sm text-gray-700">
                Denne oppskriften er ferdig og klar, men vises ikke i katalogen på nettstedet ennå.
                Trykk på knappen, så blir den synlig for alle med det samme.
              </p>
              <form action={makeRecipeLive} className="mt-3">
                <input type="hidden" name="candidateId" value={candidateId} />
                {/* Samme lasteindikator som ved sidebytte: umiddelbar tilbakemelding på at klikket er
                    registrert mens systemet gjør oppskriften synlig. Projiseringen kan ta titalls
                    sekunder (ruta tillater opptil 60 s), så nødbremsen heves over det så indikatoren
                    ikke slukner før handlingen faktisk er ferdig og siden svarer. */}
                <FormBusyIndicator slowActionMs={65000} />
                <button
                  type="submit"
                  className="rounded bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700"
                >
                  Gjør synlig på nettstedet
                </button>
                <span className="ml-2 align-middle text-xs text-gray-500">
                  Du får en bekreftelse her når den er synlig.
                </span>
              </form>
            </div>
          ) : (
            <div className="mt-1 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-medium">Ikke klar for katalogen ennå.</p>
              <p className="mt-1">
                Oppskriften er publisert, men er ikke godkjent for den offentlige katalogen ennå.
                Dette ordnes automatisk av systemet – du trenger ikke gjøre noe.
              </p>
            </div>
          )}
        </Section>
      ) : null}

      {/* Problemkortene (ADR 0160): trekkspill der ett kort er åpent om gangen. Røde kort må løses
          før publisering, gule bør sjekkes, grønne er avgjort. */}
      {cardIssues.length > 0 ? (
        <Section
          id="problemer"
          title={`Problemer som krever vurdering (${openIssues.length} åpne${decidedCount > 0 ? `, ${decidedCount} avgjort` : ""})`}
        >
          {bannerSection === "issues" ? <StatusBanner status={status} /> : null}
          <p className="mb-3 mt-1 text-sm text-gray-600">
            Ta ett kort om gangen: rødt må løses før publisering, gult bør sjekkes. Når du lagrer en
            beslutning blir kortet grønt og viser hva som skjer videre.
          </p>
          <IssueAccordion cards={cards} initialOpenId={initialOpenId} />
          {detail.explanationShort || detail.requiredActions.length > 0 ? (
            <AnimatedDetails
              className="mt-4 text-sm text-gray-600"
              summaryClassName="cursor-pointer text-gray-700"
              summary="Systemets samlede vurdering (bakgrunn)"
            >
              {detail.explanationShort ? (
                <p className="text-sm text-gray-700">{detail.explanationShort}</p>
              ) : null}
              {detail.requiredActions.length > 0 ? (
                <>
                  <p className="mt-2 text-sm font-medium text-gray-900">
                    Systemet mener dette må på plass:
                  </p>
                  <ul className="mt-1 list-disc space-y-1 pl-6 text-sm text-gray-700">
                    {detail.requiredActions.map((action, i) => (
                      <li key={i}>{action}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              {detail.explanationCaveats.length > 0 ? (
                <ul className="mt-2 list-disc space-y-1 pl-6 text-xs text-gray-500">
                  {detail.explanationCaveats.map((caveat, i) => (
                    <li key={i}>{caveat}</li>
                  ))}
                </ul>
              ) : null}
            </AnimatedDetails>
          ) : null}
        </Section>
      ) : detail.blockers.length > 0 ? (
        // Ingen problemkort, men gaten holdt kandidaten tilbake av andre grunner – vis dem.
        <Section id="problemer" title="Hvorfor holdt tilbake">
          <ul className="list-disc space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-4 pl-8 text-sm text-amber-900">
            {detail.blockers.map((blocker, i) => (
              <li key={i}>{blocker}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      {/* Datahull (ADR 0190): systemet fyller dem selv. Bare innsyn, ingen handling for redaktøren.
          For publiserte oppskrifter står samme oversikt under «Synlighet i katalogen». */}
      {detail.candidate.status !== "published" && dataGaps.length > 0 ? (
        <Section id="data" title="Data systemet fyller inn">
          <p className="text-sm text-gray-600">
            Disse ingrediensene mangler fortsatt noe. Systemet henter det selv fra godkjente kilder,
            eller avklarer at det ikke trengs. Du trenger ikke gjøre noe.
          </p>
          <DataGapSummary gaps={dataGaps} />
        </Section>
      ) : null}

      {/* «Send til ny kjøring» (ADR 0158/0159): eksplisitt bekreftelse med ærlig utfall – aldri
          stille automatikk. Beslutningene er lagret uansett; tidsplan-kjøringen er fallback. */}
      {canEditCandidate ? (
        <Section id="ny-kjoring" title="Send til ny kjøring">
          {bannerSection === "run" ? <StatusBanner status={status} /> : null}
          <div className="mt-1 rounded-lg border border-gray-200 bg-gray-50 p-4">
            <p className="text-sm text-gray-700">
              {resolutions.length === 0
                ? "Når du har lagret beslutninger på kortene over, legges de inn i oppskriften ved neste kjøring. Du kan be systemet ta oppskriften nå."
                : requeuePending
                  ? `${resolutions.length === 1 ? "Beslutningen din er lagret og ber" : `${resolutions.length} beslutninger er lagret, og minst én ber`} om at oppskriften settes opp på nytt. Systemet tar den ved neste kjøring – eller du kan be om at den tas nå.`
                  : `${resolutions.length === 1 ? "Beslutningen din er lagret og legges" : `${resolutions.length} beslutninger er lagret og legges`} inn ved neste kjøring. Du kan be systemet ta oppskriften nå.`}
            </p>
            <form action={requestPipelineRun} className="mt-3">
              <input type="hidden" name="candidateId" value={candidateId} />
              <input type="hidden" name="recipeTitle" value={title} />
              <FormBusyIndicator />
              <button
                type="submit"
                className="rounded bg-gray-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-gray-700"
              >
                Send til ny kjøring nå
              </button>
              <span className="ml-2 align-middle text-xs text-gray-500">
                Du får beskjed her om varselet kom fram.
              </span>
            </form>
          </div>
        </Section>
      ) : null}

      {/* Beslutning (ADR 0082/0187/0189): publisering bare gjennom gaten; redaktøren ser hva
          agentkontrollen har avgjort, og kan forkaste eller angre. */}
      <Section id="beslutning" title="Vurdering">
        {decision ? (
          <DecisionInsight
            candidateId={candidateId}
            label={DECISION_LABEL[decision.decision] ?? decision.decision}
            notes={decision.notes ?? null}
            reviewedBy={decision.reviewedBy ?? null}
          />
        ) : (
          <form action={decideRecipe} className="em-card p-4">
            <input type="hidden" name="candidateId" value={candidateId} />
            <input type="hidden" name="decision" value="rejected" />
            <FormBusyIndicator />
            <p className="text-sm text-gray-900">
              {openBlockers.length > 0
                ? `Oppskriften publiseres av seg selv når ${openBlockers.length === 1 ? "det røde kortet" : `de ${openBlockers.length} røde kortene`} over er løst og en ny kjøring godkjenner den.`
                : "Oppskriften publiseres av seg selv når en ny kjøring godkjenner den."}{" "}
              Agentkontrollen vurderer også om den bør forkastes, for eksempel fordi kilden ikke
              oppgir mengder. Du trenger ikke gjøre noe her.
            </p>
            <label htmlFor="notes" className="mt-3 block text-sm font-medium text-gray-900">
              Vil du forkaste den selv? Skriv gjerne hvorfor (valgfritt)
            </label>
            <textarea
              id="notes"
              name="notes"
              rows={2}
              className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-sm"
              placeholder="Begrunnelse …"
            />
            <div className="mt-3">
              <ConfirmSubmitButton
                confirmText="Forkaste oppskriften? Den arkiveres ved neste kjøring. Du kan angre før det."
                className="rounded border border-red-300 px-3 py-1 text-sm font-medium text-red-700 hover:bg-red-50"
              >
                Forkast
              </ConfirmSubmitButton>
            </div>
          </form>
        )}
        {/* Menneskelig overstyring (ADR 0148/0189): bare redaktøren, aldri agentene, kan publisere
            tross kontrollen. Ligger sammenfoldet, siden vanlig flyt ikke trenger den. */}
        {!decision ? (
          <details className="em-card mt-3 p-4">
            <summary className="cursor-pointer text-sm font-medium text-gray-900">
              Publisere likevel, selv om kontrollen holder den tilbake?
            </summary>
            <form action={decideRecipe} className="mt-3">
              <input type="hidden" name="candidateId" value={candidateId} />
              <input type="hidden" name="decision" value="approved" />
              <input type="hidden" name="overrideBlockers" value="1" />
              <FormBusyIndicator />
              {openBlockers.length > 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  <p className="font-medium">
                    {openBlockers.length === 1
                      ? "Oppskriften har 1 uløst rødt kort:"
                      : `Oppskriften har ${openBlockers.length} uløste røde kort:`}
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">
                    {openBlockers.map((issue) => (
                      <li key={issue.id}>
                        {reviewIssueHeadline(
                          issue,
                          resolveIssueIngredientName(issue, ingredientNames),
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <p className="mt-2 text-sm text-gray-700">
                Anbefalt er å løse problemene over, så publiseres oppskriften av seg selv. Velger du
                å publisere nå, publiseres den slik den er, med manglene. Det føres i beslutningen
                at du overstyrte kontrollen, og det tas i bruk ved neste kjøring.
              </p>
              <label
                htmlFor="override-notes"
                className="mt-3 block text-sm font-medium text-gray-900"
              >
                Hvorfor? (valgfritt)
              </label>
              <textarea
                id="override-notes"
                name="notes"
                rows={2}
                className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-sm"
              />
              <div className="mt-3">
                <ConfirmSubmitButton
                  confirmText="Publisere oppskriften tross kontrollen? Den publiseres med manglene, og overstyringen føres i beslutningen."
                  className="rounded bg-amber-600 px-3 py-1 text-sm font-medium text-white hover:bg-amber-700"
                >
                  Overstyr og publiser likevel
                </ConfirmSubmitButton>
              </div>
            </form>
          </details>
        ) : null}
      </Section>
    </main>
  );
}
