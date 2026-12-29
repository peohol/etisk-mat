import type { Metadata } from "next";
import Link from "next/link";
import type { IngredientGapDimension, Ingredient } from "@etisk-mat/domain";
import {
  currentRecipeReviewDecisions,
  gapDimensionKey,
  pendingReviewCandidateIds,
} from "@etisk-mat/domain";
import { loadCatalogReadiness } from "@etisk-mat/repository";
import { loadIngredientGapState } from "@/data/ingredient-gaps";
import { loadRecipeReviewDecisions } from "@/lib/supabase/recipe-review";
import { loadPublishedIngredients } from "@/data/published-ingredients";
import { getLiveIngredients } from "@/data/live-ingredients";
import { findPipelineDir, loadPipelineAdminData } from "@/data/pipeline-admin";
import { publishedRecipeViews } from "@/lib/recipe-data";
import { selectPublishedNotLive } from "@/data/live-catalog-status";
import { loadNewVersions } from "@/data/new-recipe-versions";
import { loadRecipeDataGapsByCandidate } from "@/data/recipe-readiness";
import { hasServingsGap } from "@/data/ingredient-gaps-core";
import { candidateStatusLabel, GAP_DIMENSION_LABEL } from "../_components/labels";
import { EmptyState, PageHeader, Pill, Section } from "../_components/admin-ui";
import {
  agentFillRemovalAnchor,
  isRemovableAgentFillDimension,
} from "@/app/ingredienser/[slug]/agent-fill-removal";
import { FormBusyIndicator } from "../_components/FormBusyIndicator";
import { showNewVersions } from "./actions";
import { AgentFillOverviewList } from "./AgentFillOverview";
import { AGENT_FILL_OVERVIEW_DIMENSIONS, buildAgentFillOverview } from "@/data/agent-fill-overview";
import { loadRecentAgentFillTasks } from "@/lib/supabase/agent-fill-tasks";

export const metadata: Metadata = {
  title: "Oppskrifter og data (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Beregner hull + leser beslutninger per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

// `showNewVersions` skriver flere oppskrifter til databasen i samme forespørsel (ADR 0172).
export const maxDuration = 60;

/** Kvitteringen etter «Vis alle på nettstedet». */
function NewVersionsOutcome({
  vist,
  feilet,
  avbrutt,
  stoppet,
  remaining,
}: {
  vist?: string;
  feilet?: string;
  avbrutt?: string;
  stoppet?: string;
  remaining: number;
}) {
  if (vist === undefined && stoppet === undefined) return null;
  const shown = Number(vist) || 0;
  const failed = Number(feilet) || 0;
  const interrupted = Number(avbrutt) || 0;
  const notReached = remaining - failed - interrupted;
  const isDone = stoppet === undefined && failed + interrupted + remaining === 0;
  const text = stoppet
    ? "Ingenting ble endret, fordi nettstedet ikke kan skrive til databasen akkurat nå."
    : [
        shown === 1
          ? "Én oppskrift er oppdatert på nettstedet."
          : `${shown} oppskrifter er oppdatert på nettstedet.`,
        ...(failed > 0
          ? [`${failed} kunne ikke oppdateres. Systemet må se på dem; å prøve igjen hjelper ikke.`]
          : []),
        ...(interrupted > 0
          ? [
              `${interrupted} ble avbrutt av en feil. Prøv igjen; skjer det på nytt, må systemet se på dem.`,
            ]
          : []),
        ...(notReached > 0 ? [`${notReached} gjenstår. Trykk en gang til.`] : []),
      ].join(" ");
  return (
    <p
      role="status"
      className={`mt-6 rounded-lg border p-4 text-sm ${
        isDone
          ? "border-green-200 bg-green-50 text-green-900"
          : "border-amber-200 bg-amber-50 text-amber-900"
      }`}
    >
      {text}
    </p>
  );
}

/**
 * «Oppskrifter og data» (ADR 0152, ADR 0190): det som faktisk venter på redaktøren, og innsyn i det
 * systemet gjør selv. Datahull i ingrediensene (klima, pris, næring, dyrevelferd) fylles av systemet
 * og er aldri en oppgave for redaktøren; de vises bare som en rolig status. En oppskrift er klar for
 * katalogen først når alle ingrediensene har data på plass (eller hullet er avklart som «ikke aktuelt»).
 */
export default async function AdminGapsPage({
  searchParams,
}: {
  searchParams: Promise<{ vist?: string; feilet?: string; avbrutt?: string; stoppet?: string }>;
}) {
  const outcome = await searchParams;
  const [gapState, recipeDecisions, publishedIngredients, liveIngredients, views, agentFillTasks] =
    await Promise.all([
      loadIngredientGapState(),
      loadRecipeReviewDecisions(),
      loadPublishedIngredients(),
      getLiveIngredients(),
      publishedRecipeViews(),
      loadRecentAgentFillTasks(),
    ]);

  // ── 1) Oppskrifter systemet arbeider med (problemer løses av agentkøen, ADR 0181/0189) ───────
  const pipeline = loadPipelineAdminData();
  const pendingCandidateIds = new Set(
    pendingReviewCandidateIds(
      pipeline.candidates
        .filter((candidate) => candidate.status === "needs_review")
        .map((candidate) => candidate.id),
      currentRecipeReviewDecisions(recipeDecisions, pipeline.candidates),
    ),
  );
  const candidateRows = pipeline.candidates
    .filter((candidate) => pendingCandidateIds.has(candidate.id))
    .map((candidate) => ({
      id: candidate.id,
      title: candidate.sourceTitle ?? candidate.recipeId ?? "Uten tittel",
      status: candidateStatusLabel(candidate.status),
    }));

  // ── 2) Publiserte oppskrifter som ikke er synlige ennå (ADR 0172), delt på publiseringsklar ─────
  const publishedNotLive = selectPublishedNotLive(
    pipeline.candidates,
    loadCatalogReadiness(findPipelineDir()),
    new Set(views.map((view) => view.id)),
  );
  const dataGapsByCandidate = await loadRecipeDataGapsByCandidate(
    publishedNotLive.map((recipe) => recipe.candidateId),
    gapState,
  );
  const newVersions = await loadNewVersions(gapState);
  const waitingForSubRecipe = publishedNotLive.filter((recipe) => recipe.waitingFor.length > 0);
  const readyForCatalog = publishedNotLive.filter(
    (recipe) =>
      recipe.waitingFor.length === 0 &&
      (dataGapsByCandidate.get(recipe.candidateId) ?? []).length === 0,
  );
  // Porsjoner som ikke står i kilden må avklares; resten av hullene fyller systemet selv (#674).
  const waiting = publishedNotLive.filter(
    (recipe) => recipe.waitingFor.length === 0 && !readyForCatalog.includes(recipe),
  );
  const waitingForServings = waiting.filter((recipe) =>
    hasServingsGap(dataGapsByCandidate.get(recipe.candidateId) ?? []),
  );
  const waitingForData = waiting.filter((recipe) => !waitingForServings.includes(recipe));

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
    gapState.open.flatMap((gap) =>
      gap.missing.map((dimension) => gapDimensionKey(gap.ingredientId, dimension)),
    ),
  );
  const agentFillOverview = buildAgentFillOverview(agentFillTasks, AGENT_FILL_OVERVIEW_DIMENSIONS, {
    openGapKeys,
  });
  const openGapCount = openGapKeys.size;

  const nothingToDo = readyForCatalog.length + newVersions.length === 0;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <PageHeader
        title="Oppskrifter og data"
        lede="Oppskrifter som er klare til å vises, og det systemet arbeider med. Problemer i oppskriftene og manglende data om ingrediensene løser systemet selv."
      />

      <NewVersionsOutcome {...outcome} remaining={newVersions.length} />

      {nothingToDo ? (
        <div className="mt-8">
          <EmptyState>Ingenting venter på deg akkurat nå.</EmptyState>
        </div>
      ) : null}

      {newVersions.length > 0 ? (
        <Section
          title="Nye versjoner av synlige oppskrifter"
          count={newVersions.length}
          description="Disse oppskriftene er på nettstedet, men i en eldre versjon. De nye er kontrollert og klare. Ett klikk viser alle."
        >
          <div className="em-card p-4">
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {newVersions.map((recipe) => (
                <li key={recipe.candidateId}>
                  <Link
                    href={`/admin/pipeline/${recipe.candidateId}`}
                    className="text-green-800 hover:underline"
                  >
                    {recipe.title}
                  </Link>
                </li>
              ))}
            </ul>
            <form action={showNewVersions} className="mt-4">
              <FormBusyIndicator slowActionMs={65000} />
              <button
                type="submit"
                className="rounded bg-green-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-700"
              >
                {newVersions.length === 1
                  ? "Vis den nye versjonen på nettstedet"
                  : `Vis alle ${newVersions.length} på nettstedet`}
              </button>
              <p className="mt-2 text-xs text-gray-500">Det kan ta opptil et minutt.</p>
            </form>
          </div>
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

      {waitingForSubRecipe.map((recipe) => (
        <p key={recipe.candidateId} className="mt-6 text-sm text-gray-600">
          {recipe.title} bruker en annen oppskrift som ikke er ferdig:{" "}
          {recipe.waitingFor.join(", ")}. Den dukker opp her når systemet er ferdig med den.
        </p>
      ))}

      {waitingForServings.length > 0 ? (
        <p className="mt-6 text-sm text-gray-600">
          Kilden oppgir ikke ett bestemt antall porsjoner for disse oppskriftene:{" "}
          {waitingForServings.map((recipe) => recipe.title).join(", ")}. En agent anslår antallet,
          og en annen kontrollerer det. Oppskriftene dukker opp her når det er gjort.
        </p>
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

      {candidateRows.length > 0 ? (
        <Section
          title="Oppskrifter til vurdering"
          count={candidateRows.length}
          description="Systemet løser problemene i disse oppskriftene. De publiseres av seg selv når en ny kjøring godkjenner dem, og agentkontrollen forkaster dem som ikke kan bli gode nok. Du kan se hva som er gjort, og forkaste selv."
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
                    className="font-medium text-gray-900 hover:underline"
                  >
                    Se oppskriften →
                  </Link>
                </p>
              </li>
            ))}
          </ul>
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
            return slug ? `/ingredienser/${slug}${anchor}` : "/ingredienser";
          }}
        />
      </Section>
    </main>
  );
}
