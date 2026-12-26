import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  openBlockerIssues,
  parseAgentRejectionNotes,
  type EvidenceItem,
  type Recipe,
  type ReviewIssue,
  type ReviewResolution,
} from "@etisk-mat/domain";
import { AnimatedDetails } from "@/components/AnimatedDetails";
import { RecipeDetail } from "@/components/RecipeDetail";
import {
  loadCandidateIngredientNames,
  loadCandidateRecipe,
  loadRecipeReviewDetail,
  type CandidateIngredientNames,
} from "@/data/recipe-review";
import {
  resolveIssueIngredientName,
  reviewIssueExplanationText,
  reviewIssueHeadline,
} from "@/data/review-issue-name";
import {
  DECISION_ACTION_LABEL,
  describeDecisionInput,
  sortBlockersFirst,
} from "@/data/review-decision-summary";
import { loadReviewIssuesForCandidate, openRecipeProblems } from "@/data/review-issue";
import { groupRecipeDataGaps, type RecipeDataGap } from "@/data/ingredient-gaps-core";
import { loadRecipeDataGaps } from "@/data/recipe-readiness";
import { candidateRecipeAsItWillBe } from "@/data/recipe-edit-baseline";
import { ScrollToSection } from "../_components/ScrollToSection";
import { buildRecipeAdminData } from "@/lib/recipe-admin-data";
import { deriveLabels, ingredientNameById, pipelineRecipeView } from "@/lib/recipe-data";
import { loadActiveDisplayOverrides } from "@/lib/supabase/ingredient-display-override";
import { resolveGuidedSteps } from "@/lib/guided-steps";
import { getRecipeReviewRepository } from "@/lib/supabase/recipe-review";
import { loadActiveRecipeOverrides } from "@/lib/supabase/recipe-override";
import { loadReviewResolutions } from "@/lib/supabase/review-resolution";
import { BackLink, Pill } from "../../_components/admin-ui";
import { candidateStatusLabel, READINESS_GAP_LABEL } from "../../_components/labels";
import { decideRecipe, makeRecipeLive, requestPipelineRun, undoRecipeDecision } from "../actions";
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
const STATUS_BANNER: Record<string, { tone: string; text: string; section: "top" | "run" }> = {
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
  run_sent: {
    tone: "bg-green-50 text-green-800 border-green-200",
    text: "Systemet er varslet og setter oppskriften opp på nytt ved neste kjøring (starter normalt innen kort tid).",
    section: "run",
  },
  run_skipped: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Automatisk varsling er ikke slått på i dette miljøet. Oppskriften tas ved neste kjøring.",
    section: "run",
  },
  run_failed: {
    tone: "bg-amber-50 text-amber-800 border-amber-200",
    text: "Varselet kom ikke fram til systemet. Oppskriften tas ved neste kjøring, eller du kan prøve igjen.",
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
      text: "Oppskriften mangler fortsatt noe, og kan vises når alt er på plass. Under ser du hva som gjenstår.",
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

const SERVINGS_GAP_TEXT =
  "Kilden oppgir ikke ett bestemt antall porsjoner. Tallet vi har, er et anslag, og næring, klima og pris per porsjon bygger på det. Oppskriften vises ikke på nettstedet før det er bestemt hvordan slike anslag skal vises.";

/** Kort oversikt over åpne datahull, gruppert per område («Klima: Vann, Laurbærblad»). */
function DataGapSummary({ gaps }: { gaps: readonly RecipeDataGap[] }) {
  const groups = groupRecipeDataGaps(gaps);
  if (groups.length === 0) return null;
  return (
    <ul className="mt-2 list-disc space-y-0.5 pl-6 text-sm text-gray-700">
      {groups.map((group) => (
        <li key={group.dimension}>
          {READINESS_GAP_LABEL[group.dimension]}: {group.names.join(", ")}
        </li>
      ))}
    </ul>
  );
}

/** Merkelapp for et problem: rød «Må løses», gul «Bør sjekkes», grønn «Løst». */
function ProblemPill({ issue, solved }: { issue: ReviewIssue; solved: boolean }) {
  if (solved) return <Pill tone="success">Løst</Pill>;
  return issue.severity === "blocker" ? (
    <Pill tone="danger">Må løses</Pill>
  ) : (
    <Pill tone="warning">Bør sjekkes</Pill>
  );
}

/**
 * Innsyn i oppskriftens problemer (ADR 0181/0189): agentene løser dem med uavhengig kontroll, og
 * spørsmål bare et menneske kan avgjøre kommer på «Spørsmål til deg». Derfor ingen skjema her.
 */
function ProblemList({
  issues,
  resolutionByIssue,
  names,
}: {
  issues: readonly ReviewIssue[];
  resolutionByIssue: ReadonlyMap<string, ReviewResolution>;
  names: CandidateIngredientNames;
}) {
  return (
    <ul className="space-y-2">
      {issues.map((issue) => {
        const resolution = resolutionByIssue.get(issue.id);
        const name = resolveIssueIngredientName(issue, names);
        const details = resolution
          ? describeDecisionInput(resolution, ingredientNameById)
          : [reviewIssueExplanationText(issue, name)];
        return (
          <li key={issue.id} className="em-card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <ProblemPill issue={issue} solved={resolution !== undefined} />
              <span className="text-sm font-medium text-gray-900">
                {reviewIssueHeadline(issue, name)}
              </span>
            </div>
            {resolution ? (
              <p className="mt-2 text-sm text-gray-700">
                {DECISION_ACTION_LABEL[resolution.action]}. Tas i bruk ved neste kjøring.
              </p>
            ) : null}
            {details.map((line, i) => (
              <p key={i} className="mt-1 text-sm text-gray-600">
                {line}
              </p>
            ))}
          </li>
        );
      })}
    </ul>
  );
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
  searchParams: Promise<{ status?: string }>;
}) {
  const { candidateId } = await params;
  const { status } = await searchParams;
  const detail = loadRecipeReviewDetail(candidateId);
  if (!detail) notFound();

  const repo = getRecipeReviewRepository();
  const decision = repo ? await repo.findByCandidate(candidateId).catch(() => null) : null;
  const title = detail.recipe?.title ?? detail.candidate.sourceTitle ?? candidateId;
  const bannerSection = status ? STATUS_BANNER[status]?.section : undefined;

  // Review-issues (ADR 0102/0103): fil-artefaktene + lagrede løsninger (Supabase).
  const issues = loadReviewIssuesForCandidate(candidateId);
  const issueIds = new Set(issues.map((issue) => issue.id));
  const resolutions =
    issues.length > 0
      ? (await loadReviewResolutions()).filter((resolution) => issueIds.has(resolution.issueId))
      : [];
  const resolutionByIssue = new Map(
    resolutions.map((resolution) => [resolution.issueId, resolution]),
  );
  // Åpne blokkere (ADR 0148): godkjenning omgår publiseringsgaten (ADR 0082) og publiserer oppskriftsfila
  // som den er, så disse manglene ville fulgt med. Signalet leses fra selve issue-artefaktet, ikke fra
  // Supabase-resolusjonene: en lagret, men ikke-anvendt resolusjon endrer ikke fila før pipelinen kjører
  // på nytt, og skal derfor ikke skjule advarselen (Codex P1).
  const openBlockers = openBlockerIssues(issues);

  const ingredientNames: CandidateIngredientNames = loadCandidateIngredientNames(candidateId);

  // ── Oppskriften «slik den blir» (ADR 0160): fil-oppskriften + lagrede beslutninger + admin-overlegg ──
  // Beslutningene overlegges DETERMINISTISK med samme planlegger som worker-apply (ADR 0149), slik at
  // lagrede beslutninger («sett mengde», «fjern» …) vises umiddelbart i oppskriften øverst – selv om
  // selve fila først endres ved neste pipeline-kjøring. `enter_data`-bevis injiseres i skåringen på
  // samme måte som effekt-forhåndsvisningen gjør det.
  // Admin-overlegget (ADR 0152/0159) anvendes SIST. Samme funksjon gir lagringen utgangspunktet, så
  // linjeposisjonene editoren sender tilbake peker på de samme linjene (issue #601).
  const fileRecipe = loadCandidateRecipe(candidateId);
  const extraEvidence = new Map<string, EvidenceItem[]>();
  let requeuePending = false;
  let effectiveRecipe: Recipe | undefined;
  if (fileRecipe) {
    const overrides = await loadActiveRecipeOverrides();
    const { recipe, plan } = candidateRecipeAsItWillBe({
      fileRecipe,
      issues,
      resolutions,
      override: overrides.get(fileRecipe.id),
      now: new Date().toISOString(),
    });
    effectiveRecipe = recipe;
    requeuePending = plan?.requeue ?? false;
    for (const evidence of plan?.evidenceToWrite ?? []) {
      if (evidence.subjectType !== "ingredient" || evidence.subjectId === undefined) continue;
      const list = extraEvidence.get(evidence.subjectId) ?? [];
      list.push(evidence);
      extraEvidence.set(evidence.subjectId, list);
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
  // Porsjoner kan ikke hentes fra en datakilde: står antallet ikke i oppskriftens kilde, må det avklares.
  const servingsGaps = dataGaps.filter((gap) => gap.dimension === "servings");
  const fillableGaps = dataGaps.filter((gap) => gap.dimension !== "servings");

  let recipePreview: ReactNode = null;
  if (effectiveRecipe) {
    try {
      const view = pipelineRecipeView(
        effectiveRecipe,
        undefined,
        undefined,
        undefined,
        extraEvidence,
        undefined,
        undefined,
        await loadActiveDisplayOverrides(),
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

  // ── Problemene, blokkere øverst ──
  // Åpne datahull i ingrediensene vises for seg (`dataGaps`, ADR 0190), så de er ikke med her.
  const openProblems = openRecipeProblems(issues, resolutions);
  const listedProblems = sortBlockersFirst(
    issues.filter((issue) => resolutionByIssue.has(issue.id) || openProblems.includes(issue)),
  );
  const solvedCount = listedProblems.length - openProblems.length;

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <BackLink href="/admin/gaps">Oppskrifter og data</BackLink>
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
      {bannerSection === "run" ? (
        <ScrollToSection targetId="ny-kjoring" nonce={Date.now()} />
      ) : null}
      {status?.startsWith("live_") ? (
        <ScrollToSection targetId="synlighet" nonce={Date.now()} />
      ) : null}

      {/* Oppskriften slik den blir seende ut – samme visning som den ferdige oppskriftssiden, med
          innebygd redigering (ADR 0152/0159). */}
      <Section id="oppskrift" title="Slik blir oppskriften">
        <p className="text-sm text-gray-600">
          Dette er oppskriften slik den vil se ut for besøkende, med løsningene under regnet inn.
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
            <div className="mt-1 space-y-3 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-700">
              {servingsGaps.length > 0 ? (
                <div>
                  <p className="font-medium text-gray-900">Antall porsjoner er ikke avklart.</p>
                  <p className="mt-1">{SERVINGS_GAP_TEXT}</p>
                  <DataGapSummary gaps={servingsGaps} />
                </div>
              ) : null}
              {fillableGaps.length > 0 ? (
                <div>
                  <p className="font-medium text-gray-900">
                    {servingsGaps.length > 0
                      ? "Systemet fyller inn resten."
                      : "Nesten klar – systemet fyller inn det siste."}
                  </p>
                  <p className="mt-1">
                    Noen ingredienser mangler fortsatt data. Systemet henter det selv fra godkjente
                    kilder, og knappen for å vise oppskriften kommer her når alt er på plass. Du
                    trenger ikke gjøre noe med dem.
                  </p>
                  <DataGapSummary gaps={fillableGaps} />
                </div>
              ) : null}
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

      {/* Problemene løses av agentene med uavhengig kontroll (ADR 0181). Bare innsyn her. */}
      {listedProblems.length > 0 ? (
        <Section
          id="problemer"
          title={`Problemer i oppskriften (${openProblems.length} åpne${solvedCount > 0 ? `, ${solvedCount} løst` : ""})`}
        >
          <p className="mb-3 mt-1 text-sm text-gray-600">
            Systemet løser disse selv, og en uavhengig kontroll sjekker hver løsning. Du trenger
            ikke gjøre noe. Må du avgjøre noe, kommer det på{" "}
            <Link href="/admin/sporsmal" className="font-medium text-gray-900 underline">
              Spørsmål til deg
            </Link>
            .
          </p>
          <ProblemList
            issues={listedProblems}
            resolutionByIssue={resolutionByIssue}
            names={ingredientNames}
          />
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
        // Ingen registrerte problemer, men gaten holdt kandidaten tilbake av andre grunner – vis dem.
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
      {detail.candidate.status !== "published" && servingsGaps.length > 0 ? (
        <Section id="porsjoner" title="Antall porsjoner er ikke avklart">
          <p className="text-sm text-gray-600">{SERVINGS_GAP_TEXT}</p>
          <DataGapSummary gaps={servingsGaps} />
        </Section>
      ) : null}
      {detail.candidate.status !== "published" && fillableGaps.length > 0 ? (
        <Section id="data" title="Data systemet fyller inn">
          <p className="text-sm text-gray-600">
            Disse ingrediensene mangler fortsatt noe. Systemet henter det selv fra godkjente kilder,
            eller avklarer at det ikke trengs. Du trenger ikke gjøre noe.
          </p>
          <DataGapSummary gaps={fillableGaps} />
        </Section>
      ) : null}

      {/* «Send til ny kjøring» (ADR 0158/0159): eksplisitt bekreftelse med ærlig utfall – aldri
          stille automatikk. Agentene bestiller selv kjøring for løsningene sine. */}
      {canEditCandidate ? (
        <Section id="ny-kjoring" title="Send til ny kjøring">
          {bannerSection === "run" ? <StatusBanner status={status} /> : null}
          <div className="mt-1 rounded-lg border border-gray-200 bg-gray-50 p-4">
            <p className="text-sm text-gray-700">
              {resolutions.length === 0
                ? "Systemet tar oppskriften ved neste kjøring. Du kan be om at den tas nå, for eksempel etter at du har redigert den."
                : requeuePending
                  ? `${resolutions.length === 1 ? "1 løsning er lagret og gjør" : `${resolutions.length} løsninger er lagret og gjør`} at oppskriften settes opp på nytt ved neste kjøring. Du kan be om at den tas nå.`
                  : `${resolutions.length === 1 ? "1 løsning er lagret og legges" : `${resolutions.length} løsninger er lagret og legges`} inn ved neste kjøring. Du kan be om at den tas nå.`}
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
                ? `Oppskriften publiseres av seg selv når ${openBlockers.length === 1 ? "problemet" : `de ${openBlockers.length} problemene`} over er løst og en ny kjøring godkjenner den.`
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
                      ? "Oppskriften har 1 uløst problem:"
                      : `Oppskriften har ${openBlockers.length} uløste problemer:`}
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
