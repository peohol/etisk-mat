import type { Metadata } from "next";
import Link from "next/link";
import type { IngredientGapDimension, Ingredient } from "@etisk-mat/domain";
import { pendingReviewCandidateIds } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper, loadLiveCatalogAllowlist } from "@etisk-mat/repository";
import { computeOpenIngredientGaps } from "@/data/ingredient-gaps";
import { loadSubstitutionsForRecipe } from "@/lib/supabase/ingredient-substitution";
import { loadRecipeReviewDecisions } from "@/lib/supabase/recipe-review";
import { loadReviewResolutions } from "@/lib/supabase/review-resolution";
import { loadPublishedIngredients } from "@/data/published-ingredients";
import { getLiveIngredients } from "@/data/live-ingredients";
import { findPipelineDir, loadPipelineAdminData } from "@/data/pipeline-admin";
import { loadAllReviewIssues, openIssueCountByCandidate } from "@/data/review-issue";
import {
  appliedSuggestionKey,
  loadAgentSubstitutionEntries,
  resolveAgentSuggestions,
  type DisplayRecipeLines,
} from "@/data/agent-substitution-suggestions";
import { publishedRecipeViews } from "@/lib/recipe-data";
import { selectPublishedNotLive } from "@/data/live-catalog-status";
import { loadRecipeDataGapsByCandidate } from "@/data/recipe-readiness";
import { gapDimensionKey } from "@/data/ingredient-gaps-core";
import { nameByIngredientId } from "@/data/recipe-edit-facts";
import { candidateStatusLabel, GAP_DIMENSION_LABEL } from "../_components/labels";
import { EmptyState, PageHeader, Pill, Section } from "../_components/admin-ui";
import {
  agentFillRemovalAnchor,
  isRemovableAgentFillDimension,
} from "@/app/ingredienser/[slug]/agent-fill-removal";
import { AgentSuggestionsReview } from "./AgentSuggestionsReview";
import { AgentFillOverviewList } from "./AgentFillOverview";
import { AGENT_FILL_OVERVIEW_DIMENSIONS, buildAgentFillOverview } from "@/data/agent-fill-overview";
import { loadRecentAgentFillTasks } from "@/lib/supabase/agent-fill-tasks";

export const metadata: Metadata = {
  title: "Mangler (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Beregner hull + leser forslag/beslutninger per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

const mapRecipeId = createFixtureIdToUuidMapper();

/**
 * «Mangler og forslag» (ADR 0152, ADR 0190): det som faktisk venter på redaktøren, og innsyn i det
 * systemet gjør selv. Datahull i ingrediensene (klima, pris, næring, dyrevelferd) fylles av systemet
 * og er aldri en oppgave for redaktøren; de vises bare som en rolig status. En oppskrift er klar for
 * katalogen først når alle ingrediensene har data på plass (eller hullet er avklart som «ikke aktuelt»).
 */
export default async function AdminGapsPage() {
  const [
    openGaps,
    recipeDecisions,
    reviewResolutions,
    publishedIngredients,
    liveIngredients,
    views,
    agentFillTasks,
  ] = await Promise.all([
    computeOpenIngredientGaps(),
    loadRecipeReviewDecisions(),
    loadReviewResolutions(),
    loadPublishedIngredients(),
    getLiveIngredients(),
    publishedRecipeViews(),
    loadRecentAgentFillTasks(),
  ]);

  // ── 1) Oppskrifter som venter på vurdering eller har spørsmål til redaktøren ─────────────────
  const pipeline = loadPipelineAdminData();
  const decidedCandidateIds = new Set(recipeDecisions.map((decision) => decision.candidateId));
  const pendingCandidateIds = new Set(
    pendingReviewCandidateIds(
      pipeline.candidates
        .filter((candidate) => candidate.status === "needs_review")
        .map((candidate) => candidate.id),
      recipeDecisions,
    ),
  );
  // Bare spørsmål redaktøren skal ta stilling til; datahull løser systemet selv (ADR 0190).
  const openIssues = openIssueCountByCandidate(loadAllReviewIssues(), reviewResolutions);
  // «Publisert» er en fil-kø-status; SYNLIG i appen er et Supabase-faktum (ADR 0156). En `published`
  // kandidat vises bare når oppskriften faktisk er live – ellers er den et spøkelse admin ikke kan
  // handle på.
  const liveRecipeIds = new Set(views.map((view) => view.id));
  const candidateRows = pipeline.candidates
    .filter(
      (candidate) =>
        candidate.status !== "rejected" &&
        (candidate.status !== "published" ||
          (candidate.recipeId !== undefined && liveRecipeIds.has(candidate.recipeId))) &&
        ((candidate.status === "needs_review" && pendingCandidateIds.has(candidate.id)) ||
          (openIssues.get(candidate.id) ?? 0) > 0),
    )
    .map((candidate) => ({
      id: candidate.id,
      title: candidate.sourceTitle ?? candidate.recipeId ?? "Uten tittel",
      status: candidateStatusLabel(candidate.status),
      needsDecision: candidate.status === "needs_review" && !decidedCandidateIds.has(candidate.id),
      openIssues: openIssues.get(candidate.id) ?? 0,
    }));

  // ── 2) Publiserte oppskrifter som ikke er synlige ennå (ADR 0172), delt på publiseringsklar ─────
  const publishedNotLive = selectPublishedNotLive(
    pipeline.candidates,
    loadLiveCatalogAllowlist(findPipelineDir()),
    liveRecipeIds,
  );
  const dataGapsByCandidate = await loadRecipeDataGapsByCandidate(
    publishedNotLive.map((recipe) => recipe.candidateId),
    openGaps,
  );
  const readyForCatalog = publishedNotLive.filter(
    (recipe) => (dataGapsByCandidate.get(recipe.candidateId) ?? []).length === 0,
  );
  const waitingForData = publishedNotLive.filter(
    (recipe) => (dataGapsByCandidate.get(recipe.candidateId) ?? []).length > 0,
  );

  // ── 3) Innsyn: det systemet fyller selv ──────────────────────────────────────────────────────
  const ingredientById = new Map<string, Ingredient>();
  for (const ingredient of publishedIngredients) ingredientById.set(ingredient.id, ingredient);
  const slugByIngredientId = new Map(
    publishedIngredients.map((ingredient) => [ingredient.id, ingredient.slug] as const),
  );
  if (liveIngredients.status === "ok") {
    for (const { ingredient } of liveIngredients.items) {
      ingredientById.set(ingredient.id, ingredient);
      if (!slugByIngredientId.has(ingredient.id)) {
        slugByIngredientId.set(ingredient.id, ingredient.slug);
      }
    }
  }
  const openGapKeys = new Set(
    openGaps.flatMap((gap) =>
      gap.missing.map((dimension) => gapDimensionKey(gap.ingredientId, dimension)),
    ),
  );
  const agentFillOverview = buildAgentFillOverview(agentFillTasks, AGENT_FILL_OVERVIEW_DIMENSIONS, {
    openGapKeys,
  });
  const openGapCount = openGapKeys.size;

  // ── 4) KI-foreslåtte byttealternativer (ADR 0124/0140) ───────────────────────────────────────
  const suggestionEntries = loadAgentSubstitutionEntries();
  const suggestionRecipeIds = new Set(suggestionEntries.map((entry) => entry.recipeId));
  const appliedKeys = new Set<string>();
  for (const view of views) {
    if (!suggestionRecipeIds.has(view.id)) continue;
    const stored = await loadSubstitutionsForRecipe(mapRecipeId(view.id));
    for (const sub of stored) {
      if (sub.provenanceRunId !== undefined) {
        appliedKeys.add(
          appliedSuggestionKey(view.id, sub.recipeIngredientPosition, sub.provenanceRunId),
        );
      }
    }
  }
  const displayRecipesById = new Map<string, DisplayRecipeLines>(
    views.map((view) => [view.id, { lineNames: view.ingredients.map((line) => line.name) }]),
  );
  const agentSuggestions = resolveAgentSuggestions(
    suggestionEntries,
    displayRecipesById,
    new Map(nameByIngredientId),
    appliedKeys,
  );

  const nothingToDo =
    candidateRows.length === 0 && readyForCatalog.length === 0 && agentSuggestions.length === 0;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <PageHeader
        title="Mangler og forslag"
        lede="Det som venter på deg, samlet på ett sted. Manglende data om ingrediensene (klima, pris, næring og dyrevelferd) fyller systemet inn selv – det trenger du ikke gjøre noe med."
      />

      {nothingToDo ? (
        <div className="mt-8">
          <EmptyState>🎉 Ingenting venter på deg akkurat nå.</EmptyState>
        </div>
      ) : null}

      {candidateRows.length > 0 ? (
        <Section
          title="Oppskrifter til vurdering"
          count={candidateRows.length}
          description="Nye oppskrifter som venter på at problemene løses. De publiseres av seg selv når en ny kjøring godkjenner dem, og agentkontrollen forkaster dem som ikke kan bli gode nok. Du kan se hva som er avgjort, og forkaste selv."
        >
          <ul className="space-y-2">
            {candidateRows.map((candidate) => (
              <li key={candidate.id} className="em-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-gray-900">{candidate.title}</span>
                  <Pill tone={candidate.status.tone}>{candidate.status.label}</Pill>
                </div>
                <p className="mt-2 text-sm">
                  <Link
                    href={`/admin/pipeline/${candidate.id}`}
                    className="font-medium text-amber-800 hover:underline"
                  >
                    {candidate.needsDecision
                      ? "Se oppskriften →"
                      : candidate.openIssues === 1
                        ? "1 spørsmål å svare på →"
                        : `${candidate.openIssues} spørsmål å svare på →`}
                  </Link>
                </p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {readyForCatalog.length > 0 ? (
        <Section
          title="Klar til å vises i katalogen"
          count={readyForCatalog.length}
          description="Disse oppskriftene har alt på plass. Legg gjerne inn et bilde, og gjør dem synlige med ett klikk."
        >
          <ul className="space-y-2">
            {readyForCatalog.map((recipe) => (
              <li key={recipe.candidateId} className="em-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-gray-900">{recipe.title}</span>
                  <Pill tone="info">Ikke synlig ennå</Pill>
                </div>
                <p className="mt-2 text-sm">
                  <Link
                    href={`/admin/pipeline/${recipe.candidateId}#synlighet`}
                    className="font-medium text-green-800 hover:underline"
                  >
                    Gjør synlig på nettstedet →
                  </Link>
                </p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {waitingForData.length > 0 ? (
        <p className="mt-6 text-sm text-gray-600">
          {waitingForData.length === 1
            ? `1 oppskrift (${waitingForData[0]!.title}) er nesten klar. Systemet fyller inn de siste dataene, og den dukker opp her når alt er på plass.`
            : `${waitingForData.length} oppskrifter (${waitingForData.map((recipe) => recipe.title).join(", ")}) er nesten klare. Systemet fyller inn de siste dataene, og de dukker opp her når alt er på plass.`}
        </p>
      ) : null}

      {pipeline.inbox.length > 0 ? (
        <p className="mt-4 text-sm text-gray-600">
          {pipeline.inbox.length === 1
            ? "1 ny oppskrift ligger i innboksen og venter på å bli behandlet av systemet."
            : `${pipeline.inbox.length} nye oppskrifter ligger i innboksen og venter på å bli behandlet av systemet.`}{" "}
          Du trenger ikke gjøre noe med dem ennå.
        </p>
      ) : null}

      {agentSuggestions.length > 0 ? (
        <Section
          title="Foreslåtte byttealternativer"
          count={agentSuggestions.length}
          description="Forslag til hva en ingrediens i en oppskrift kan byttes med. Godkjenn dem du vil ta i bruk – de vises på oppskriftssiden."
        >
          <AgentSuggestionsReview suggestions={agentSuggestions} />
        </Section>
      ) : null}

      <Section
        title="Fylles automatisk"
        count={agentFillOverview.filled.length}
        description="Pris, klima- og miljøtall, dyrevelferd og næringsinnhold legger systemet inn selv fra godkjente kilder, og en uavhengig kontroll sjekker hvert valg. Du trenger ikke gjøre noe her."
      >
        <p className="mb-3 text-sm text-gray-600">
          {openGapCount === 0
            ? "Alle ingrediensene har data på plass."
            : openGapCount === 1
              ? "Systemet jobber med 1 manglende opplysning om en ingrediens."
              : `Systemet jobber med ${openGapCount} manglende opplysninger om ingrediensene.`}
        </p>
        <AgentFillOverviewList
          overview={agentFillOverview}
          dimensionLabel={(dimension) =>
            GAP_DIMENSION_LABEL[dimension as IngredientGapDimension] ?? dimension
          }
          nameFor={(ingredientId, fallback) =>
            ingredientById.get(ingredientId)?.canonicalName ?? fallback
          }
          hrefFor={(row) => {
            const slug = row.slug ?? slugByIngredientId.get(row.ingredientId);
            // Står fyllingen fortsatt, ligger «fjern»-modulen i kortet; ellers lenker vi til siden.
            const stillFilled = !openGapKeys.has(gapDimensionKey(row.ingredientId, row.dimension));
            const anchor =
              stillFilled && isRemovableAgentFillDimension(row.dimension)
                ? `#${agentFillRemovalAnchor(row.dimension)}`
                : "";
            return slug ? `/ingredienser/${slug}${anchor}` : "/admin/ingredients";
          }}
        />
      </Section>
    </main>
  );
}
