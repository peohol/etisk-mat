import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import {
  openBlockerIssues,
  pendingReviewIssues,
  type ReviewIssue,
  type ReviewResolution,
  type ReviewResolutionAuditEntry,
} from "@etisk-mat/domain";
import { AnimatedDetails } from "@/components/AnimatedDetails";
import {
  loadCandidateIngredientNames,
  loadRecipeReviewDetail,
  type CandidateIngredientNames,
} from "@/data/recipe-review";
import { resolveIssueIngredientName, reviewIssueHeadline } from "@/data/review-issue-name";
import { availableResolutionActions, loadReviewIssuesForCandidate } from "@/data/review-issue";
import { canonicalIngredientOptions } from "@/data/published-ingredients";
import { ReviewIssueForm } from "../_components/ReviewIssueForm";
import { getRecipeReviewRepository } from "@/lib/supabase/recipe-review";
import { loadReviewResolutions } from "@/lib/supabase/review-resolution";
import { loadAuditEntriesForCandidate } from "@/lib/supabase/review-resolution-audit";
import { BackLink, Pill } from "../../_components/admin-ui";
import { candidateStatusLabel } from "../../_components/labels";
import { decideRecipe, undoIssueResolution, undoRecipeDecision } from "../actions";
import { ConfirmSubmitButton } from "../../_components/ConfirmSubmitButton";

export const metadata: Metadata = {
  title: "Vurder oppskrift (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser admins beslutning fra Supabase + kandidaten fra fil-køen per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

const DECISION_LABEL: Record<string, string> = {
  approved: "Godkjent for publisering",
  rejected: "Forkastet",
};

const STATUS_BANNER: Record<string, { tone: string; text: string }> = {
  ok: { tone: "bg-green-50 text-green-800 border-green-200", text: "Beslutningen er lagret." },
  undone: {
    tone: "bg-gray-50 text-gray-700 border-gray-200",
    text: "Beslutningen er angret – oppskriften er tilbake i køen.",
  },
  nostore: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Databasen er ikke tilgjengelig i dette miljøet – beslutningen ble ikke lagret.",
  },
  stale: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Kandidaten står ikke lenger til vurdering (pipelinen har flyttet den) – beslutningen ble ikke lagret.",
  },
  blockers_open: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Oppskriften har fortsatt uløste blokkere. Løs dem under «Problemer som krever vurdering», eller bruk «Overstyr og publiser likevel» for å publisere med manglene.",
  },
  error: {
    tone: "bg-red-50 text-red-800 border-red-200",
    text: "Klarte ikke å lagre beslutningen. Prøv igjen.",
  },
  issue_ok: {
    tone: "bg-green-50 text-green-800 border-green-200",
    text: "Beslutningen for problemet er lagret.",
  },
  issue_undone: {
    tone: "bg-gray-50 text-gray-700 border-gray-200",
    text: "Beslutningen for problemet er angret – problemet er åpent igjen.",
  },
  issue_error: {
    tone: "bg-red-50 text-red-800 border-red-200",
    text: "Klarte ikke å lagre beslutningen for problemet. Sjekk feltene og prøv igjen.",
  },
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function formatScore(value: number): string {
  return value.toLocaleString("nb-NO", { maximumFractionDigits: 1 });
}

function formatPercent(value: number): string {
  return `${Math.round(value * 100)} %`;
}

const RESOLUTION_ACTION_LABEL: Record<string, string> = {
  set_quantity: "Mengde satt",
  remove: "Linje fjernet",
  dismiss: "Avvist",
  requeue: "Sendt til ny kjøring",
  choose_match: "Match valgt",
  enter_data: "Data lagt inn",
  borrow_data: "Data lånt",
  incorporate_subrecipe: "Underoppskrift flettet",
  link_subrecipe: "Underoppskrift koblet",
  edit_steps: "Steg rettet",
};

/** Audit-hendelsestype → etikett + tone (ADR 0122). */
const AUDIT_EVENT_BADGE: Record<string, { label: string; tone: string }> = {
  applied: { label: "Lagret", tone: "bg-green-100 text-green-800" },
  undone: { label: "Angret", tone: "bg-gray-200 text-gray-700" },
};

/** Formaterer et audit-tidspunkt til norsk dato/klokkeslett. Faller tilbake til rå streng ved ugyldig dato. */
function formatAuditTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("nb-NO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Beslutningshistorikk for kandidaten (ADR 0122): den append-only audit-loggen, nyeste først. Viser
 * hvem (best-effort), når og hva for hver `applied`/`undone`-hendelse – så angre ikke er sporløst.
 */
function DecisionHistory({
  entries,
  issueLabels,
}: {
  entries: ReviewResolutionAuditEntry[];
  /** issueId → brukerrettet etikett (fra fil-issuene), for kontekst per rad. */
  issueLabels: Map<string, string>;
}) {
  return (
    <ol className="space-y-2">
      {entries.map((entry) => {
        const badge = AUDIT_EVENT_BADGE[entry.event] ?? {
          label: entry.event,
          tone: "bg-gray-100 text-gray-700",
        };
        return (
          <li key={entry.id} className="em-card p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded px-2 py-0.5 text-xs font-medium ${badge.tone}`}>
                {badge.label}
              </span>
              <span className="text-sm text-gray-900">
                {RESOLUTION_ACTION_LABEL[entry.action] ?? entry.action}
              </span>
              <span className="ml-auto text-xs text-gray-500">
                {formatAuditTimestamp(entry.recordedAt)}
              </span>
            </div>
            <p className="mt-1 text-xs text-gray-500">
              {issueLabels.get(entry.issueId) ?? entry.issueId}
              {entry.reviewedBy ? ` · ${entry.reviewedBy}` : " · ukjent admin"}
            </p>
            {entry.notes ? <p className="mt-1 text-xs text-gray-600">{entry.notes}</p> : null}
          </li>
        );
      })}
    </ol>
  );
}

/** Kompakt visning av et allerede avgjort problem, med angre-knapp. */
function ResolvedIssueRow({
  candidateId,
  issue,
  resolution,
  ingredientName,
}: {
  candidateId: string;
  issue: ReviewIssue;
  resolution: ReviewResolution;
  ingredientName?: string;
}) {
  return (
    <div className="em-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-gray-900">{reviewIssueHeadline(issue, ingredientName)}</span>
        <span className="rounded bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800">
          {RESOLUTION_ACTION_LABEL[resolution.action] ?? resolution.action}
        </span>
      </div>
      {resolution.notes ? <p className="mt-1 text-xs text-gray-600">{resolution.notes}</p> : null}
      <form action={undoIssueResolution} className="mt-2">
        <input type="hidden" name="candidateId" value={candidateId} />
        <input type="hidden" name="issueId" value={issue.id} />
        <ConfirmSubmitButton
          confirmText="Angre denne beslutningen? Problemet blir åpent igjen. Hendelsen føres i beslutningshistorikken."
          className="text-xs text-gray-500 hover:text-gray-800 hover:underline"
        >
          Angre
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
  searchParams: Promise<{ status?: string }>;
}) {
  const { candidateId } = await params;
  const { status } = await searchParams;
  const detail = loadRecipeReviewDetail(candidateId);
  if (!detail) notFound();

  const repo = getRecipeReviewRepository();
  const decision = repo ? await repo.findByCandidate(candidateId).catch(() => null) : null;
  const banner = status ? STATUS_BANNER[status] : undefined;
  const title = detail.recipe?.title ?? detail.candidate.sourceTitle ?? candidateId;

  // Review-issues (ADR 0102/0103): fil-artefaktene + admins resolusjoner (Supabase). Åpne = uten
  // beslutning ennå; avgjorte vises kompakt med angre-mulighet.
  const issues = loadReviewIssuesForCandidate(candidateId);
  const issueIds = new Set(issues.map((issue) => issue.id));
  const resolutions =
    issues.length > 0
      ? (await loadReviewResolutions()).filter((resolution) => issueIds.has(resolution.issueId))
      : [];
  const resolutionByIssue = new Map(
    resolutions.map((resolution) => [resolution.issueId, resolution]),
  );
  const openIssues = pendingReviewIssues(issues, resolutions);
  const decidedIssues = issues.filter((issue) => resolutionByIssue.has(issue.id));
  // Åpne blokkere (ADR 0148): godkjenning omgår publiseringsgaten (ADR 0082) og publiserer oppskriftsfila
  // som den er, så disse manglene ville fulgt med. Signalet leses fra selve issue-artefaktet, ikke fra
  // Supabase-resolusjonene: en lagret, men ikke-anvendt resolusjon endrer ikke fila før pipelinen kjører
  // på nytt, og skal derfor ikke skjule advarselen (Codex P1). Gjør godkjenning med åpne blokkere til en
  // eksplisitt, bekreftet overstyring i stedet for en skjult felle.
  const openBlockers = openBlockerIssues(issues);

  // Beslutningshistorikk (ADR 0122): den append-only audit-loggen for kandidaten, nyeste først. Tom
  // uten Supabase. Etikett-kart issueId → gate-label gir kontekst per rad.
  const auditEntries = await loadAuditEntriesForCandidate(candidateId);
  // Navn-oppslag (repo-eier-tilbakemelding): «Fetaost mangler dyrevelferdsdata» i stedet for «(linje 2)».
  const ingredientNames: CandidateIngredientNames = loadCandidateIngredientNames(candidateId);
  const issueLabels = new Map(
    issues.map((issue) => [
      issue.id,
      reviewIssueHeadline(issue, resolveIssueIngredientName(issue, ingredientNames)),
    ]),
  );

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <BackLink href="/admin/gaps">Mangler og forslag</BackLink>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold text-gray-900">{title}</h1>
        {(() => {
          const status = candidateStatusLabel(detail.candidate.status);
          return <Pill tone={status.tone}>{status.label}</Pill>;
        })()}
      </div>
      <p className="mt-1 break-all text-xs text-gray-500">{detail.candidate.sourceUrl}</p>

      {banner ? (
        <p className={`mt-4 rounded-lg border p-3 text-sm ${banner.tone}`}>{banner.text}</p>
      ) : null}

      {/* Hvorfor holdt tilbake – det viktigste for vurderingen. */}
      <Section title="Hvorfor holdt tilbake">
        {detail.blockers.length === 0 ? (
          <p className="text-sm text-gray-600">
            Ingen registrerte blokkere – kandidaten står til manuell vurdering.
          </p>
        ) : (
          <ul className="list-disc space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-4 pl-8 text-sm text-amber-900">
            {detail.blockers.map((blocker, i) => (
              <li key={i}>{blocker}</li>
            ))}
          </ul>
        )}
        {detail.requiredActions.length > 0 ? (
          <>
            <p className="mt-4 text-sm font-medium text-gray-900">Hva som skal til:</p>
            <ul className="mt-1 list-disc space-y-1 pl-6 text-sm text-gray-700">
              {detail.requiredActions.map((action, i) => (
                <li key={i}>{action}</li>
              ))}
            </ul>
          </>
        ) : null}
      </Section>

      {/* Skårer (grovt estimat, eksempel-/utkastdata). */}
      {detail.scores.length > 0 ? (
        <Section title="Skårer (grovt estimat)">
          <ul className="grid gap-2 sm:grid-cols-2">
            {detail.scores.map((score) => (
              <li
                key={score.dimension}
                className="flex items-baseline justify-between em-card p-3"
              >
                <span className="text-sm text-gray-700">{score.label}</span>
                <span className="text-sm text-gray-900">
                  <span className="font-semibold">{formatScore(score.value)}</span>
                  <span className="text-gray-400">/100</span>
                  <span className="ml-2 text-xs text-gray-500">
                    sikkerhet {formatPercent(score.confidence)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {/* Forklaring i klart språk. */}
      {detail.explanationShort ? (
        <Section title="Forklaring">
          <p className="text-sm text-gray-700">{detail.explanationShort}</p>
          {detail.explanationCaveats.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-6 text-xs text-gray-500">
              {detail.explanationCaveats.map((caveat, i) => (
                <li key={i}>{caveat}</li>
              ))}
            </ul>
          ) : null}
          {detail.explanationTechnical ? (
            <AnimatedDetails
              className="mt-3 text-sm text-gray-600"
              summaryClassName="cursor-pointer text-gray-700"
              summary="Teknisk forklaring"
            >
              <p className="whitespace-pre-line">{detail.explanationTechnical}</p>
            </AnimatedDetails>
          ) : null}
        </Section>
      ) : null}

      {/* Selve oppskriften. */}
      {detail.recipe ? (
        <Section title="Oppskriften">
          <p className="text-sm text-gray-600">{detail.recipe.servings} porsjoner</p>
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
          {detail.recipe.sourcePublisher || detail.recipe.sourceLicense ? (
            <p className="mt-4 text-xs text-gray-500">
              Kilde: {detail.recipe.sourcePublisher}
              {detail.recipe.sourceLicense ? ` – ${detail.recipe.sourceLicense}` : ""}
            </p>
          ) : null}
        </Section>
      ) : (
        <Section title="Oppskriften">
          <p className="text-sm text-gray-600">
            Fant ikke oppskriftsutkastet i fil-køen for denne kandidaten.
          </p>
        </Section>
      )}

      {/* Review-problemer som krever korrigering (ADR 0102/0103). */}
      {issues.length > 0 ? (
        <Section title={`Problemer som krever vurdering (${openIssues.length} åpne)`}>
          {openIssues.length === 0 ? (
            <p className="text-sm text-gray-600">Alle registrerte problemer er avgjort.</p>
          ) : (
            <div className="space-y-4">
              {openIssues.map((issue) => (
                <ReviewIssueForm
                  key={issue.id}
                  candidateId={candidateId}
                  issue={issue}
                  actions={availableResolutionActions(
                    issue.kind,
                    detail.candidate.status === "needs_review",
                  )}
                  ingredientOptions={canonicalIngredientOptions}
                  ingredientName={resolveIssueIngredientName(issue, ingredientNames)}
                />
              ))}
            </div>
          )}
          {decidedIssues.length > 0 ? (
            <>
              <p className="mt-5 text-sm font-medium text-gray-900">Avgjorte problemer</p>
              <div className="mt-2 space-y-2">
                {decidedIssues.map((issue) => {
                  const resolution = resolutionByIssue.get(issue.id);
                  return resolution ? (
                    <ResolvedIssueRow
                      key={issue.id}
                      candidateId={candidateId}
                      issue={issue}
                      resolution={resolution}
                      ingredientName={resolveIssueIngredientName(issue, ingredientNames)}
                    />
                  ) : null;
                })}
              </div>
            </>
          ) : null}
          <div className="mt-4 rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600">
            <p className="font-medium text-gray-800">Hva skjer videre?</p>
            <p className="mt-1">
              Beslutningene dine lagres med en gang, men oppskriften endres ikke i samme øyeblikk. Den
              blir liggende her til vurdering og kjøres gjennom pipelinen på nytt ved neste
              agent-kjøring – det er DA endringene dine tas i bruk og oppskriften kan bli publisert.
              Bare handlinger som «Sett mengde», «Legg inn data», «Velg match» osv. endrer noe; et
              notat alene gjør ingenting.
            </p>
          </div>
        </Section>
      ) : null}

      {/* Beslutningshistorikk – append-only audit-logg (ADR 0122): hvem/når/hva, inkl. angre. */}
      {auditEntries.length > 0 ? (
        <Section title="Beslutningshistorikk">
          <DecisionHistory entries={auditEntries} issueLabels={issueLabels} />
          <p className="mt-3 text-xs text-gray-500">
            Uforanderlig logg over alle review-beslutninger og angringer for denne kandidaten –
            nyeste først. «Lagret» = en beslutning ble avgitt/erstattet, «Angret» = en beslutning
            ble trukket.
          </p>
        </Section>
      ) : null}

      {/* Beslutning. */}
      <Section title="Din vurdering">
        {decision ? (
          <div className="em-card p-4">
            <p className="text-sm text-gray-900">
              Avgjort:{" "}
              <span className="font-medium">
                {DECISION_LABEL[decision.decision] ?? decision.decision}
              </span>
            </p>
            {decision.notes ? <p className="mt-1 text-sm text-gray-600">{decision.notes}</p> : null}
            <form action={undoRecipeDecision} className="mt-3">
              <input type="hidden" name="candidateId" value={candidateId} />
              <ConfirmSubmitButton
                confirmText="Angre beslutningen? Oppskriften legges tilbake i køen."
                className="text-xs text-gray-500 hover:text-gray-800 hover:underline"
              >
                Angre beslutning
              </ConfirmSubmitButton>
            </form>
          </div>
        ) : (
          <form action={decideRecipe} className="em-card p-4">
            <input type="hidden" name="candidateId" value={candidateId} />
            {/* Publiserings-preview (ADR 0149): gjør eksplisitt hva godkjenning FAKTISK publiserer –
                oppskriften og skårene som allerede vises over. Ingen ny beregning; kun tydeliggjøring. */}
            <div className="mb-3 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700">
              <p className="font-medium text-gray-900">Ved publisering</p>
              <p className="mt-1">
                Oppskriften over publiseres nøyaktig slik den vises
                {detail.scores.length > 0 ? (
                  <>
                    , med disse skårene:{" "}
                    {detail.scores
                      .map((score) => `${score.label} ${formatScore(score.value)}`)
                      .join(", ")}
                    .
                  </>
                ) : (
                  " (ingen skårer beregnet ennå)."
                )}
              </p>
            </div>
            {/* Åpne blokkere (ADR 0148): godkjenning omgår gaten, så publisering ville tatt med manglene. */}
            {openBlockers.length > 0 ? (
              <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">
                  {openBlockers.length === 1
                    ? "Denne oppskriften har 1 uløst blokker som stopper publisering:"
                    : `Denne oppskriften har ${openBlockers.length} uløste blokkere som stopper publisering:`}
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {openBlockers.map((issue) => (
                    <li key={issue.id}>
                      {reviewIssueHeadline(issue, resolveIssueIngredientName(issue, ingredientNames))}
                    </li>
                  ))}
                </ul>
                <p className="mt-2">
                  Anbefalt: løs blokkerne over og kjør oppskriften gjennom pipelinen på nytt, så
                  publiseres den uten mangler. Merk: en løsning du lagrer her tas først i bruk i selve
                  oppskriften ved neste pipeline-kjøring – helt til da står blokkeren igjen. Publiserer
                  du nå, overstyrer du kontrollen og oppskriften publiseres{" "}
                  <span className="font-medium">med</span> disse manglene.
                </p>
              </div>
            ) : null}
            {/* Signal om at admin bevisst overstyrer åpne blokkere (server re-sjekker og krever dette). */}
            <input
              type="hidden"
              name="overrideBlockers"
              value={openBlockers.length > 0 ? "1" : "0"}
            />
            <label htmlFor="notes" className="block text-sm font-medium text-gray-900">
              Notat (valgfritt)
            </label>
            <textarea
              id="notes"
              name="notes"
              rows={3}
              className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-sm"
              placeholder="Begrunnelse for beslutningen …"
            />
            <p className="mt-3 text-xs text-gray-500">
              {openBlockers.length > 0
                ? "«Overstyr og publiser likevel» publiserer oppskriften tross blokkerne, «Forkast» arkiverer den. Valget tas i bruk ved neste pipeline-kjøring."
                : "«Godkjenn» merker oppskriften for publisering, «Forkast» arkiverer den. Valget tas i bruk ved neste pipeline-kjøring."}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {openBlockers.length > 0 ? (
                <ConfirmSubmitButton
                  name="decision"
                  value="approved"
                  confirmText={`Publisere tross ${openBlockers.length} uløst${openBlockers.length === 1 ? " blokker" : "e blokkere"}? Oppskriften publiseres med disse manglene. Overstyringen føres i beslutningen og beslutningshistorikken.`}
                  className="rounded bg-amber-600 px-3 py-1 text-sm font-medium text-white hover:bg-amber-700"
                >
                  Overstyr og publiser likevel
                </ConfirmSubmitButton>
              ) : (
                <button
                  type="submit"
                  name="decision"
                  value="approved"
                  className="rounded bg-green-600 px-3 py-1 text-sm font-medium text-white hover:bg-green-700"
                >
                  Godkjenn for publisering
                </button>
              )}
              <button
                type="submit"
                name="decision"
                value="rejected"
                className="rounded border border-red-300 px-3 py-1 text-sm font-medium text-red-700 hover:bg-red-50"
              >
                Forkast
              </button>
            </div>
          </form>
        )}
      </Section>
    </main>
  );
}
