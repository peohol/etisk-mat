import type { Metadata } from "next";
import Link from "next/link";
import type { IngredientGapDimension, Ingredient } from "@etisk-mat/domain";
import { pendingReviewCandidateIds } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { computeCoveredDimensionKeys, computeIngredientGaps } from "@/data/ingredient-gaps";
import { loadIngredientGapHints } from "@/lib/supabase/ingredient-gap-hint";
import { loadActiveAdminEvidenceByIngredientId } from "@/lib/supabase/ingredient-admin-evidence";
import { loadIngredientWelfareSources } from "@/lib/supabase/ingredient-welfare-source";
import { loadIngredientDataBorrows } from "@/lib/supabase/ingredient-data-borrow";
import { loadSubstitutionsForRecipe } from "@/lib/supabase/ingredient-substitution";
import { loadRecipeReviewDecisions } from "@/lib/supabase/recipe-review";
import { loadReviewResolutions } from "@/lib/supabase/review-resolution";
import { eligibleWelfareIngredientIds } from "@/data/welfare-source-eligibility";
import { loadPublishedIngredients } from "@/data/published-ingredients";
import { getLiveIngredients } from "@/data/live-ingredients";
import { loadPipelineAdminData } from "@/data/pipeline-admin";
import { loadAllReviewIssues, openIssueCountByCandidate } from "@/data/review-issue";
import {
  buildGapFillReviewItems,
  buildNutritionGapPointers,
  gapKey,
  loadAgentGapFillEntries,
} from "@/data/agent-gap-fill-suggestions";
import { buildGapFillPreview, type GapFillPreview } from "@/data/gap-fill-preview";
import {
  appliedSuggestionKey,
  loadAgentSubstitutionEntries,
  resolveAgentSuggestions,
  type DisplayRecipeLines,
} from "@/data/agent-substitution-suggestions";
import { loadLiveCatalogAllowlist } from "@etisk-mat/repository";
import { publishedRecipeViews } from "@/lib/recipe-data";
import { selectPublishedNotLive } from "@/data/live-catalog-status";
import { findPipelineDir } from "@/data/pipeline-admin";
import { nameByIngredientId } from "@/data/recipe-edit-facts";
import { candidateStatusLabel } from "../_components/labels";
import { EmptyState, PageHeader, Pill, Section } from "../_components/admin-ui";
import { GapFillReview } from "./GapFillReview";
import {
  agentFillRemovalAnchor,
  isRemovableAgentFillDimension,
} from "@/app/ingredienser/[slug]/agent-fill-removal";
import { NutritionGapNotice, type NutritionGapPointerWithSlug } from "./NutritionGapNotice";
import { AgentSuggestionsReview } from "./AgentSuggestionsReview";
import { AgentFillOverviewList } from "./AgentFillOverview";
import {
  ADMIN_APPROVAL_RETIRED_DIMENSIONS,
  AGENT_FILL_OVERVIEW_DIMENSIONS,
  buildAgentFillOverview,
} from "@/data/agent-fill-overview";
import { loadRecentAgentFillTasks } from "@/lib/supabase/agent-fill-tasks";

export const metadata: Metadata = {
  title: "Mangler (admin) – Etisk mat",
  robots: { index: false, follow: false },
};

// Beregner hull + leser forslag/beslutninger per forespørsel – kan ikke være statisk.
export const dynamic = "force-dynamic";

const DIMENSION_LABELS: Record<IngredientGapDimension, string> = {
  nutrition: "Næring",
  environment: "Miljø",
  welfare: "Dyrevelferd",
  price: "Pris",
};

function hintKey(ingredientId: string, dimension: string): string {
  return `${ingredientId}::${dimension}`;
}

const mapRecipeId = createFixtureIdToUuidMapper();

/**
 * «Mangler» er admin-flatens samlede oppgaveliste (ADR 0152): alt som venter på en avgjørelse eller
 * mangler data, med lenker RETT til siden og kortet der endringen faktisk gjøres. Slår sammen den
 * tidligere Forslag-siden (gap-fill), byttealternativ-forslagene og oppskrifter til vurdering.
 */
export default async function AdminGapsPage() {
  const [
    gaps,
    hints,
    adminEvidence,
    welfareSources,
    borrows,
    recipeDecisions,
    reviewResolutions,
    publishedIngredients,
    liveIngredients,
    views,
    agentFillTasks,
  ] = await Promise.all([
    computeIngredientGaps(),
    loadIngredientGapHints(),
    loadActiveAdminEvidenceByIngredientId(),
    loadIngredientWelfareSources(),
    loadIngredientDataBorrows(),
    loadRecipeReviewDecisions(),
    loadReviewResolutions(),
    loadPublishedIngredients(),
    getLiveIngredients(),
    publishedRecipeViews(),
    loadRecentAgentFillTasks(),
  ]);

  // LIVE, admin-opprettede ingredienser (UUID-id) ligger kun i Supabase, ikke i det publiserte
  // korpuset. Fyll-hull-forslagene ble bakt med et id-utledet «navn» da agent-steget kjørte uten
  // Supabase-oppslag – for en UUID ble det en meningsløs streng. Bygg et navn/slug-oppslag fra den
  // levende katalogen så vi kan vise et menneskelig navn (og en fungerende lenke) i stedet.
  const liveNameById = new Map<string, string>();
  const liveSlugById = new Map<string, string>();
  if (liveIngredients.status === "ok") {
    for (const { ingredient } of liveIngredients.items) {
      liveNameById.set(ingredient.id, ingredient.canonicalName);
      liveSlugById.set(ingredient.id, ingredient.slug);
    }
  }

  // ── 1) Oppskrifter som venter på vurdering (fra pipelinen) ────────────────────────────────────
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
  const openIssues = openIssueCountByCandidate(loadAllReviewIssues(), reviewResolutions);
  // «Publisert» er en fil-kø-status; SYNLIG i appen er et Supabase-faktum (ADR 0156). Etter en
  // katalog-nullstilling (Fase 2) er DB tømt, men fil-køens `published`-kandidater ligger igjen
  // committet. Vi surfacer derfor bare en `published`-kandidat i «venter på deg» når oppskriften
  // FAKTISK er live i DB (finnes blant `views`) – ellers er den et spøkelse admin ikke kan handle på.
  // needs_review-kandidater (i køen, ikke live ennå) er upåvirket. I normal drift er publisert == live.
  const liveRecipeIds = new Set(views.map((view) => view.id));
  // Publiserte + allowlistede oppskrifter som ikke er synlige i katalogen ennå (ADR 0172).
  // Gjenbruker `views`/`liveRecipeIds` her i stedet for å laste `publishedRecipeViews()` på nytt.
  const publishedNotLive = selectPublishedNotLive(
    pipeline.candidates,
    loadLiveCatalogAllowlist(findPipelineDir()),
    liveRecipeIds,
  );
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
      needsDecision:
        candidate.status === "needs_review" && !decidedCandidateIds.has(candidate.id),
      openIssues: openIssues.get(candidate.id) ?? 0,
    }));

  // ── 2) Forslag til gjennomgang (gap-fill, ADR 0147) ──────────────────────────────────────────
  const approvedKeys = new Set<string>();
  for (const [ingredientId, evidence] of adminEvidence) {
    for (const item of evidence) {
      if (item.dimension) approvedKeys.add(gapKey(ingredientId, item.dimension));
    }
  }
  for (const source of welfareSources) {
    approvedKeys.add(gapKey(source.ingredientId, "welfare"));
  }
  for (const borrow of borrows) {
    if (borrow.nutritionFromId) approvedKeys.add(gapKey(borrow.ingredientId, "nutrition"));
  }
  const dismissedKeys = new Set<string>();
  // Et AKTIVT «sendt til agentene»-hint på en dimensjon som ALLEREDE er dekket = admin har bedt om en NY
  // kjøring (ADR 0152-oppfølging). Normalt lukkes hintet ved godkjenning, så et gjenværende innsendt hint
  // betyr en bevisst gjen-innsending – da skal det nye forslaget vises selv om det finnes data fra før.
  // MEN: godkjenning rydder hintet «best effort» (feilen ignoreres i `approveGapFill`/`saveIngredientData-
  // Borrow`). Blir hintet hengende etter en VELLYKKET godkjenning, er det grums – ikke en bevisst gjen-
  // innsending – og skal IKKE få et allerede godkjent forslag til å dukke opp igjen (Codex P2). Derfor
  // gjenåpner et innsendt hint kun et hull som ikke allerede er godkjent (`approvedKeys`).
  const reopenedKeys = new Set<string>();
  for (const hint of hints) {
    const key = gapKey(hint.ingredientId, hint.dimension);
    if (hint.status === "dismissed") dismissedKeys.add(key);
    if (hint.status === "submitted" && !approvedKeys.has(key)) reopenedKeys.add(key);
  }
  // Et gjenåpnet hull regnes ikke som «allerede godkjent» – ellers ville re-kjørings-forslaget blitt
  // filtrert bort av den eksisterende dataen, og admin ville aldri sett resultatet av den nye kjøringen.
  const effectiveApprovedKeys = new Set(
    [...approvedKeys].filter((key) => !reopenedKeys.has(key)),
  );
  // Overstyr det bakte navnet med det ekte navnet fra den levende katalogen der vi har det (retter
  // rå UUID-«navn» for live ingredienser; korpus-ingrediensenes bakte navn er allerede korrekte).
  const entries = loadAgentGapFillEntries().map((entry) => {
    const liveName = liveNameById.get(entry.ingredientId);
    return liveName ? { ...entry, ingredientName: liveName } : entry;
  });
  // Ingrediens-oppslaget (korpus ∪ live): trengs både for LIVE-dekningssjekken under og for
  // forhåndsvisningene lenger nede – bygd én gang her.
  const ingredientById = new Map<string, Ingredient>();
  for (const ingredient of publishedIngredients) ingredientById.set(ingredient.id, ingredient);
  if (liveIngredients.status === "ok") {
    for (const { ingredient } of liveIngredients.items) ingredientById.set(ingredient.id, ingredient);
  }
  // LIVE dekningsnøkler: (ingrediens, område) som ALLEREDE har data målt med nøyaktig samme signaler som
  // ingredienssiden. Innebakte forslag for en dekket dimensjon er foreldet (dataen kan ha kommet til ETTER
  // at forslaget ble bakt – f.eks. egne Matvaretabellen-tall i stedet for et datalån) og skjules, så admin
  // aldri bes om å reviewe noe som er i orden (CLAUDE.md; ADR 0176). Et bevisst gjenåpnet hull
  // (`reopenedKeys`) er unntaket – da vil admin se resultatet av den nye kjøringen selv om data finnes.
  const coveredKeys = await computeCoveredDimensionKeys(ingredientById.values());
  const effectiveCoveredKeys = new Set([...coveredKeys].filter((key) => !reopenedKeys.has(key)));
  // Klima, dyrevelferd, næring og pris fylles nå av systemet selv og kontrolleres uavhengig (ADR 0177,
  // trinn A), så redaktøren får ikke lenger «Godkjenn»-kort for dem – bare innsyn i «Fylles automatisk»
  // under, og kan rette valget på ingredienssiden (kildedyr, datalån, eller fjerne automatiske klimatall
  // og priser).
  const agentFilledDimensions = new Set(ADMIN_APPROVAL_RETIRED_DIMENSIONS);
  const gapFillItems = buildGapFillReviewItems(
    entries,
    effectiveApprovedKeys,
    dismissedKeys,
    eligibleWelfareIngredientIds(),
    effectiveCoveredKeys,
  ).filter((item) => !agentFilledDimensions.has(item.dimension));
  const openGapKeys = new Set(
    gaps.flatMap((gap) => gap.missing.map((dimension) => `${gap.ingredientId}::${dimension}`)),
  );
  const agentFillOverview = buildAgentFillOverview(agentFillTasks, AGENT_FILL_OVERVIEW_DIMENSIONS, {
    openGapKeys,
  });
  // Forhåndsvisning per forslag (ADR 0147-oppfølging): hvilke konkrete verdier godkjenningen legger inn,
  // om det gir en skår, og hva som fortsatt mangler. Miljø-utfallet regnes med den ekte skåringsformelen,
  // så vi trenger selve ingrediensen – `ingredientById` (korpus ∪ live) er bygd over.
  const entryByKey = new Map(
    entries.map((entry) => [gapKey(entry.ingredientId, entry.dimension), entry] as const),
  );
  const gapFillPreviews: Record<string, GapFillPreview> = {};
  for (const item of gapFillItems) {
    const key = gapKey(item.ingredientId, item.dimension);
    const entry = entryByKey.get(key);
    if (entry) {
      gapFillPreviews[key] = buildGapFillPreview(entry, ingredientById.get(item.ingredientId) ?? null);
    }
  }
  const slugByIngredientId = new Map(
    publishedIngredients.map((ingredient) => [ingredient.id, ingredient.slug] as const),
  );
  // Live ingredienser er ikke i det publiserte korpuset – ta med slug-en deres så «Lån»-lenken peker
  // til riktig ingrediensside i stedet for å falle tilbake til oversikten.
  for (const [id, slug] of liveSlugById) {
    if (!slugByIngredientId.has(id)) slugByIngredientId.set(id, slug);
  }
  const nutritionPointers: NutritionGapPointerWithSlug[] = buildNutritionGapPointers(
    entries,
    effectiveApprovedKeys,
    dismissedKeys,
    effectiveCoveredKeys,
  ).map((pointer) => {
    const slug = slugByIngredientId.get(pointer.ingredientId);
    return slug ? { ...pointer, slug } : pointer;
  });

  // ── 3) KI-foreslåtte byttealternativer (ADR 0124/0140) ───────────────────────────────────────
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
    views.map((view) => [
      view.id,
      { lineNames: view.ingredients.map((line) => line.name) },
    ]),
  );
  const agentSuggestions = resolveAgentSuggestions(
    suggestionEntries,
    displayRecipesById,
    new Map(nameByIngredientId),
    appliedKeys,
  );

  // ── 4) Manglende data per ingrediens (med lenker rett til riktig kort) ───────────────────────
  const hintByKey = new Map(hints.map((hint) => [hintKey(hint.ingredientId, hint.dimension), hint]));
  const welfareEligible = eligibleWelfareIngredientIds();
  const rows = gaps
    .map((gap) => ({
      ...gap,
      dimensions: gap.missing
        .map((dimension) => ({
          dimension,
          hint: hintByKey.get(hintKey(gap.ingredientId, dimension)),
        }))
        .filter((entry) => entry.hint?.status !== "dismissed"),
    }))
    .filter((gap) => gap.dimensions.length > 0);
  const totalGaps = rows.reduce((sum, row) => sum + row.dimensions.length, 0);
  const awaitingAgent = rows.reduce(
    (sum, row) => sum + row.dimensions.filter((d) => d.hint?.status === "submitted").length,
    0,
  );

  /** Anker på ingredienssiden der mangelen faktisk fikses (ADR 0152). */
  const anchorFor = (ingredientId: string, dimension: IngredientGapDimension): string => {
    if (dimension === "nutrition") return "laan";
    if (dimension === "welfare" && welfareEligible.has(ingredientId)) return "kildedyr";
    return `gap-${dimension}`;
  };

  const nothingToDo =
    candidateRows.length === 0 &&
    publishedNotLive.length === 0 &&
    gapFillItems.length === 0 &&
    agentSuggestions.length === 0 &&
    (nutritionPointers.length === 0 || agentFilledDimensions.has("nutrition")) &&
    rows.length === 0;

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <PageHeader
        title="Mangler og forslag"
        lede="Alt som venter på deg, samlet på ett sted: oppskrifter som må vurderes, forslag du kan godkjenne med ett klikk, og data som mangler. Hver lenke tar deg rett til siden og kortet der endringen gjøres."
      />

      {nothingToDo ? (
        <div className="mt-8">
          <EmptyState>🎉 Ingenting venter på deg akkurat nå.</EmptyState>
        </div>
      ) : null}

      {candidateRows.length > 0 ? (
        <Section
          title="Oppskrifter som venter på deg"
          count={candidateRows.length}
          description="Nye oppskrifter som er ferdig behandlet av systemet og trenger et ja eller nei fra deg – eller har spørsmål du må svare på."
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
                      ? "Vurder oppskriften →"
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

      {publishedNotLive.length > 0 ? (
        <Section
          title="Klar til å vises i katalogen"
          count={publishedNotLive.length}
          description="Disse oppskriftene er ferdige og godkjente, men er ikke synlige for besøkende ennå. Åpne oppskriften og gjør den synlig med ett klikk."
        >
          <ul className="space-y-2">
            {publishedNotLive.map((recipe) => (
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

      {pipeline.inbox.length > 0 ? (
        <p className="mt-4 text-sm text-gray-600">
          {pipeline.inbox.length === 1
            ? "1 ny oppskrift ligger i innboksen og venter på å bli behandlet av systemet."
            : `${pipeline.inbox.length} nye oppskrifter ligger i innboksen og venter på å bli behandlet av systemet.`}{" "}
          Du trenger ikke gjøre noe med dem ennå.
        </p>
      ) : null}

      {gapFillItems.length > 0 ? (
        <Section
          title="Forslag du kan godkjenne"
          count={gapFillItems.length}
          description="Systemet har lett i godkjente kilder og funnet verdier for ingredienser som mangler data. Godkjenn med ett klikk – verdien vises umiddelbart."
        >
          <GapFillReview items={gapFillItems} previews={gapFillPreviews} />
        </Section>
      ) : null}

      <Section
        title="Fylles automatisk"
        count={agentFillOverview.filled.length}
        description="Pris, klima- og miljøtall, dyrevelferd og næringsinnhold legger systemet nå inn selv fra godkjente kilder, og en uavhengig kontroll sjekker hvert valg. Du trenger ikke gjøre noe her. Er du uenig i et valg, kan du rette eller fjerne det på ingredienssiden."
      >
        <AgentFillOverviewList
          overview={agentFillOverview}
          dimensionLabel={(dimension) =>
            DIMENSION_LABELS[dimension as IngredientGapDimension] ?? dimension
          }
          nameFor={(ingredientId, fallback) =>
            ingredientById.get(ingredientId)?.canonicalName ?? fallback
          }
          hrefFor={(row) => {
            const slug = row.slug ?? slugByIngredientId.get(row.ingredientId);
            // Står fyllingen fortsatt, ligger «fjern»-modulen i kortet; ellers lenker vi til hullet.
            const stillFilled = !openGapKeys.has(`${row.ingredientId}::${row.dimension}`);
            const anchor =
              stillFilled && isRemovableAgentFillDimension(row.dimension)
                ? agentFillRemovalAnchor(row.dimension)
                : anchorFor(row.ingredientId, row.dimension as IngredientGapDimension);
            return slug ? `/ingredienser/${slug}#${anchor}` : "/admin/ingredients";
          }}
        />
      </Section>

      {agentSuggestions.length > 0 ? (
        <Section
          title="Foreslåtte byttealternativer"
          count={agentSuggestions.length}
          description="Forslag til hva en ingrediens i en oppskrift kan byttes med. Godkjenn dem du vil ta i bruk – de vises på oppskriftssiden."
        >
          <AgentSuggestionsReview suggestions={agentSuggestions} />
        </Section>
      ) : null}

      {nutritionPointers.length > 0 && !agentFilledDimensions.has("nutrition") ? (
        <Section
          title="Mangler næringsinnhold"
          count={nutritionPointers.length}
          description="Næringsinnhold fylles ved å låne fra en lignende ingrediens – det gjør du direkte på ingredienssiden."
        >
          <NutritionGapNotice pointers={nutritionPointers} />
        </Section>
      ) : null}

      <Section
        title="Mangler data"
        count={totalGaps}
        description="Ingrediensene under mangler data på én eller flere områder. Lista oppdaterer seg selv – så snart dataen finnes, faller ingrediensen av. Trykk på et område for å gå rett til kortet på ingredienssiden der du kan fikse det."
      >
        {rows.length === 0 ? (
          <EmptyState>Ingen kjente datamangler akkurat nå.</EmptyState>
        ) : (
          <>
            <p className="text-sm text-gray-600">
              {totalGaps} mangel(er) på {rows.length} ingrediens(er)
              {awaitingAgent > 0 ? ` · ${awaitingAgent} sendt til systemet` : ""}.
            </p>
            <div className="mt-4 flex flex-col gap-3">
              {rows.map((row) => (
                <div key={row.ingredientId} className="em-card em-card--pad">
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <Link
                      href={`/ingredienser/${row.slug}`}
                      style={{
                        fontWeight: 600,
                        fontSize: 15,
                        textDecoration: "none",
                        color: "inherit",
                      }}
                    >
                      {row.name}
                    </Link>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {row.dimensions.map(({ dimension, hint }) => (
                        <Link
                          key={dimension}
                          href={`/ingredienser/${row.slug}#${anchorFor(row.ingredientId, dimension)}`}
                          className="em-chip em-chip--neutral"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            textDecoration: "none",
                            color: "inherit",
                          }}
                          title="Åpne ingredienssiden der dette kan fikses"
                        >
                          {DIMENSION_LABELS[dimension]}
                          {hint?.status === "submitted" ? (
                            <Pill tone="info">Sendt til systemet</Pill>
                          ) : (
                            <Pill tone="warning">Mangler</Pill>
                          )}
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </Section>
    </main>
  );
}
