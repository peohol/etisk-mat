import type { Metadata } from "next";
import Link from "next/link";
import { loadPipelineAdminData, statusNextAction } from "@/data/pipeline-admin";
import { loadAllReviewIssues, openIssueCountByCandidate } from "@/data/review-issue";
import { loadRecipeReviewDecisions } from "@/lib/supabase/recipe-review";
import { loadReviewResolutions } from "@/lib/supabase/review-resolution";
import { Banner, EmptyState, Pill, PageHeader, Section } from "../_components/admin-ui";
import { candidateStatusLabel, RECIPE_DECISION_LABEL } from "../_components/labels";

export const metadata: Metadata = {
  title: "Oppskriftspipeline (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Leser fil-køen + admins oppskrifts-beslutninger (Supabase) per forespørsel.
export const dynamic = "force-dynamic";

export default async function AdminPipelinePage() {
  const { available, inbox, candidates, ingredientDrafts } = loadPipelineAdminData();
  const recipeDecisions = await loadRecipeReviewDecisions();
  const decisionByCandidate = new Map(recipeDecisions.map((d) => [d.candidateId, d]));
  // Åpne problemer per kandidat – vises som lenke til detaljsiden der de løses, også for
  // publiserte kandidater som beholdt advarsler (de er ellers en blindvei).
  const openIssuesByCandidate = openIssueCountByCandidate(
    loadAllReviewIssues(),
    await loadReviewResolutions(),
  );

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <PageHeader
        title="Oppskriftspipeline"
        lede="Her ser du alle oppskrifter på vei inn i appen – fra de ligger i innboksen, gjennom automatisk behandling, til de er klare for vurdering. Oppskrifter merket «Til vurdering» venter på at du godkjenner eller forkaster dem."
      />

      {!available ? (
        <Banner tone="neutral">
          Fant ikke pipeline-køen i dette miljøet, så det er ingenting å vise her ennå.
        </Banner>
      ) : (
        <>
          <Section
            title="Innboks"
            count={inbox.length}
            description="Råtekster du har lagt inn, men som ennå ikke er behandlet."
          >
            {inbox.length === 0 ? (
              <EmptyState>Innboksen er tom.</EmptyState>
            ) : (
              <ul className="space-y-2">
                {inbox.map((item) => (
                  <li key={item.fileName} className="rounded-lg border border-gray-200 p-3">
                    <span className="font-medium text-gray-900">
                      {item.sourceTitle ?? item.fileName}
                    </span>
                    {item.sourceUrl ? (
                      <p className="mt-1 break-all text-xs text-gray-500">{item.sourceUrl}</p>
                    ) : null}
                    <p className="mt-1 text-sm text-gray-600">Venter på å bli behandlet.</p>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section
            title="Under arbeid og til vurdering"
            count={candidates.length}
            description="Oppskrifter som behandles automatisk. De som trenger en avgjørelse fra deg er tydelig merket."
          >
            {candidates.length === 0 ? (
              <EmptyState>Ingen oppskrifter under arbeid akkurat nå.</EmptyState>
            ) : (
              <ul className="space-y-3">
                {candidates.map((candidate) => {
                  const decision = decisionByCandidate.get(candidate.id);
                  const status = candidateStatusLabel(candidate.status);
                  const openIssues = openIssuesByCandidate.get(candidate.id) ?? 0;
                  return (
                    <li key={candidate.id} className="rounded-lg border border-gray-200 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-medium text-gray-900">
                          {candidate.sourceTitle ?? candidate.recipeId ?? "Uten tittel"}
                        </span>
                        <Pill tone={status.tone}>{status.label}</Pill>
                      </div>
                      {candidate.sourceUrl ? (
                        <p className="mt-1 break-all text-xs text-gray-500">{candidate.sourceUrl}</p>
                      ) : null}
                      <p className="mt-1 text-sm text-gray-600">
                        Neste steg: {statusNextAction(candidate.status)}
                      </p>
                      {candidate.status === "needs_review" ? (
                        <p className="mt-2 text-sm">
                          {decision ? (
                            <span className="text-gray-700">
                              Din vurdering:{" "}
                              <span className="font-medium">
                                {RECIPE_DECISION_LABEL[decision.decision] ?? decision.decision}
                              </span>{" "}
                              –{" "}
                              <Link
                                href={`/admin/pipeline/${candidate.id}`}
                                className="font-medium text-gray-900 hover:underline"
                              >
                                endre
                              </Link>
                            </span>
                          ) : (
                            <Link
                              href={`/admin/pipeline/${candidate.id}`}
                              className="font-medium text-amber-800 hover:underline"
                            >
                              Vurder oppskrift →
                            </Link>
                          )}
                        </p>
                      ) : null}
                      {candidate.status !== "rejected" && openIssues > 0 ? (
                        <p className="mt-1 text-sm">
                          <Link
                            href={`/admin/pipeline/${candidate.id}`}
                            className="font-medium text-amber-800 hover:underline"
                          >
                            {openIssues === 1
                              ? "1 problem å se på"
                              : `${openIssues} problemer å se på`}{" "}
                            →
                          </Link>
                        </p>
                      ) : null}
                      {candidate.coverage ? (
                        <p className="mt-1 text-sm text-gray-700">
                          Næringsdekning: {candidate.coverage.covered} av {candidate.coverage.total}
                          {candidate.coverage.gaps.length > 0 ? (
                            <span className="text-gray-500">
                              {" "}
                              – mangler: {candidate.coverage.gaps.join(", ")}
                            </span>
                          ) : null}
                        </p>
                      ) : null}
                      {candidate.lastError ? (
                        <p className="mt-1 text-sm text-red-700">
                          Noe gikk galt under behandlingen: {candidate.lastError}
                        </p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>

          <Section
            title="Nye ingredienser til review"
            count={ingredientDrafts.length}
            description={
              <>
                Nye ingredienser behandlingen har funnet, men ikke kjente igjen. Godkjenn, slå
                sammen eller avvis dem i{" "}
                <Link
                  href="/admin/ingredients"
                  className="font-medium text-gray-900 hover:underline"
                >
                  ingrediens-reviewen
                </Link>
                .
              </>
            }
          >
            {ingredientDrafts.length === 0 ? (
              <EmptyState>Ingen nye ingredienser akkurat nå.</EmptyState>
            ) : (
              <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                {ingredientDrafts.map((draft) => (
                  <li key={draft.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
                    <span className="font-medium text-gray-900">{draft.canonicalName}</span>
                    <Pill>{draft.category}</Pill>
                    {draft.note ? (
                      <span className="w-full text-sm text-amber-700">{draft.note}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </main>
  );
}
